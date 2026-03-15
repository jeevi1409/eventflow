const express      = require('express');
const Notification = require('../models/Notification');
const { protect }  = require('../middleware/auth');

const router = express.Router();

// ── GET /api/notifications ────────────────────────────────────────────────────
router.get('/', protect, async (req, res, next) => {
  try {
    const notifications = await Notification
      .find({ user: req.user._id })
      .sort('-createdAt')
      .limit(50);
    res.json({ notifications });
  } catch (err) { next(err); }
});

// ── GET /api/notifications/unread-count ──────────────────────────────────────
router.get('/unread-count', protect, async (req, res, next) => {
  try {
    const count = await Notification.countDocuments({ user: req.user._id, read: false });
    res.json({ count });
  } catch (err) { next(err); }
});

// ── PATCH /api/notifications/:id/read ────────────────────────────────────────
router.patch('/:id/read', protect, async (req, res, next) => {
  try {
    await Notification.findOneAndUpdate(
      { _id: req.params.id, user: req.user._id },
      { read: true, readAt: new Date() }
    );
    res.json({ message: 'Marked as read.' });
  } catch (err) { next(err); }
});

// ── POST /api/notifications/mark-all-read ────────────────────────────────────
router.post('/mark-all-read', protect, async (req, res, next) => {
  try {
    await Notification.updateMany(
      { user: req.user._id, read: false },
      { read: true, readAt: new Date() }
    );
    res.json({ message: 'All notifications marked as read.' });
  } catch (err) { next(err); }
});

// ── DELETE /api/notifications/:id ────────────────────────────────────────────
router.delete('/:id', protect, async (req, res, next) => {
  try {
    await Notification.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    res.json({ message: 'Notification deleted.' });
  } catch (err) { next(err); }
});

module.exports = router;