const express      = require('express');
const User         = require('../models/User');
const Event        = require('../models/Event');
const Booking      = require('../models/Booking');
const Notification = require('../models/Notification');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

// All admin routes require authentication + admin role
router.use(protect, authorize('admin'));

// ── GET /api/admin/stats ──────────────────────────────────────────────────────
router.get('/stats', async (req, res, next) => {
  try {
    const now       = new Date();
    const weekAgo   = new Date(now - 7 * 86400000);
    const todayStart = new Date(now.setHours(0,0,0,0));

    const [
      totalEvents, totalBookings, totalUsers,
      eventsThisWeek, bookingsToday, newUsersToday,
      revenueAgg,
    ] = await Promise.all([
      Event.countDocuments(),
      Booking.countDocuments({ status: { $ne: 'cancelled' } }),
      User.countDocuments(),
      Event.countDocuments({ createdAt: { $gte: weekAgo } }),
      Booking.countDocuments({ createdAt: { $gte: todayStart }, status: { $ne: 'cancelled' } }),
      User.countDocuments({ createdAt: { $gte: todayStart } }),
      Booking.aggregate([
        { $match: { status: { $ne: 'cancelled' } } },
        { $group: { _id: null, total: { $sum: '$amount' } } },
      ]),
    ]);

    const revenue = revenueAgg[0]?.total || 0;

    res.json({
      events:     totalEvents,
      bookings:   totalBookings,
      users:      totalUsers,
      revenue,
      eventsCh:   `+${eventsThisWeek} this week`,
      bookingsCh: `+${bookingsToday} today`,
      usersCh:    `+${newUsersToday} today`,
      revenueCh:  '+tracked live',
    });
  } catch (err) { next(err); }
});

// ── GET /api/admin/users ──────────────────────────────────────────────────────
router.get('/users', async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const users = await User
      .find()
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(Number(limit));

    // Attach booking count per user
    const ids = users.map(u => u._id);
    const counts = await Booking.aggregate([
      { $match: { user: { $in: ids } } },
      { $group: { _id: '$user', count: { $sum: 1 } } },
    ]);
    const countMap = Object.fromEntries(counts.map(c => [c._id.toString(), c.count]));

    const result = users.map(u => ({
      ...u.toJSON(),
      bookings: countMap[u._id.toString()] || 0,
    }));

    res.json({ users: result });
  } catch (err) { next(err); }
});

// ── PUT /api/admin/users/:id/role ─────────────────────────────────────────────
router.put('/users/:id/role', async (req, res, next) => {
  try {
    const { role } = req.body;
    if (!['user','admin'].includes(role)) return res.status(400).json({ message: 'Invalid role.' });
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true });
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json({ user });
  } catch (err) { next(err); }
});

// ── PUT /api/admin/users/:id/suspend ─────────────────────────────────────────
router.put('/users/:id/suspend', async (req, res, next) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true }
    );
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json({ message: 'User suspended.' });
  } catch (err) { next(err); }
});

// ── GET /api/admin/bookings ───────────────────────────────────────────────────
router.get('/bookings', async (req, res, next) => {
  try {
    const { page = 1, limit = 20 } = req.query;
    const bookings = await Booking
      .find()
      .populate('user',  'name email')
      .populate('event', 'title date price')
      .sort('-createdAt')
      .skip((page - 1) * limit)
      .limit(Number(limit));
    const total = await Booking.countDocuments();
    res.json({ bookings, total });
  } catch (err) { next(err); }
});

// ── POST /api/admin/bookings/:id/refund ──────────────────────────────────────
router.post('/bookings/:id/refund', async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    booking.refundStatus = 'processed';
    await booking.save();
    res.json({ message: 'Refund marked as processed.' });
  } catch (err) { next(err); }
});

// ── POST /api/admin/notifications (broadcast) ─────────────────────────────────
router.post('/notifications', async (req, res, next) => {
  try {
    const { audience, eventId, type, title, message } = req.body;
    if (!title || !message) return res.status(400).json({ message: 'Title and message required.' });

    let userIds = [];
    if (audience === 'all') {
      const users = await User.find({ isActive: true }).select('_id');
      userIds = users.map(u => u._id);
    } else if (audience === 'event' && eventId) {
      const bookings = await Booking.find({ event: eventId, status: { $ne: 'cancelled' } }).select('user');
      userIds = [...new Set(bookings.map(b => b.user.toString()))];
    }

    if (!userIds.length) return res.status(400).json({ message: 'No recipients found.' });

    const docs = userIds.map(uid => ({ user: uid, type: type || 'announcement', title, message }));
    await Notification.insertMany(docs);

    res.json({ message: `Notification sent to ${userIds.length} user(s).` });
  } catch (err) { next(err); }
});

module.exports = router;