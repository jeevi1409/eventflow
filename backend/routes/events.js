const express = require('express');
const { body, query, validationResult } = require('express-validator');
const Event   = require('../models/Event');
const Booking = require('../models/Booking');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

// ── GET /api/events ───────────────────────────────────────────────────────────
// Public: list published events with search + filter + pagination
router.get('/', async (req, res, next) => {
  try {
    const { search, category, page = 1, limit = 12, sort = '-date' } = req.query;
    const filter = { status: 'published', date: { $gte: new Date() } };
    if (category) filter.category = category;
    if (search)   filter.$text = { $search: search };

    const skip  = (Number(page) - 1) * Number(limit);
    const total = await Event.countDocuments(filter);
    const events = await Event
      .find(filter)
      .populate('organizer', 'name email')
      .sort(sort)
      .skip(skip)
      .limit(Number(limit))
      .lean();

    res.json({
      events,
      pagination: { total, page: Number(page), pages: Math.ceil(total / limit) },
    });
  } catch (err) { next(err); }
});

// ── GET /api/events/:id ───────────────────────────────────────────────────────
router.get('/:id', async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id).populate('organizer', 'name email');
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    res.json({ event });
  } catch (err) { next(err); }
});

// ── POST /api/events ──────────────────────────────────────────────────────────
router.post('/', protect, [
  body('title').trim().notEmpty().isLength({ max: 80 }),
  body('description').trim().notEmpty().isLength({ max: 2000 }),
  body('category').isIn(['tech','music','food','sports','art','other']),
  body('date').isISO8601().withMessage('Valid date required'),
  body('location').trim().notEmpty(),
  body('spots').isInt({ min: 1 }),
  body('price').optional().isFloat({ min: 0 }),
], async (req, res, next) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(422).json({ message: errors.array()[0].msg });

    const event = await Event.create({ ...req.body, organizer: req.user._id });
    res.status(201).json({ event });
  } catch (err) { next(err); }
});

// ── PUT /api/events/:id ───────────────────────────────────────────────────────
router.put('/:id', protect, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    // Only organizer or admin can edit
    if (event.organizer.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    const updated = await Event.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    res.json({ event: updated });
  } catch (err) { next(err); }
});

// ── DELETE /api/events/:id ────────────────────────────────────────────────────
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found.' });
    if (event.organizer.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    await Event.deleteOne({ _id: req.params.id });
    await Booking.deleteMany({ event: req.params.id });
    res.json({ message: 'Event deleted.' });
  } catch (err) { next(err); }
});

// ── GET /api/events/:id/attendees ─────────────────────────────────────────────
router.get('/:id/attendees', protect, authorize('admin'), async (req, res, next) => {
  try {
    const bookings = await Booking
      .find({ event: req.params.id, status: { $ne: 'cancelled' } })
      .populate('user', 'name email phone');
    res.json({ attendees: bookings });
  } catch (err) { next(err); }
});

module.exports = router;