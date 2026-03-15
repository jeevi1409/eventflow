const express      = require('express');
const Booking      = require('../models/Booking');
const Event        = require('../models/Event');
const Notification = require('../models/Notification');
const { protect }  = require('../middleware/auth');
const { sendEmail, templates } = require('../utils/email');

const router = express.Router();

// ── POST /api/bookings ────────────────────────────────────────────────────────
router.post('/', protect, async (req, res, next) => {
  try {
    const { eventId, tickets = 1 } = req.body;
    if (!eventId) return res.status(400).json({ message: 'eventId is required.' });

    const event = await Event.findById(eventId);
    if (!event)                   return res.status(404).json({ message: 'Event not found.' });
    if (event.status !== 'published') return res.status(400).json({ message: 'Event is not available.' });
    if (new Date(event.date) < new Date()) return res.status(400).json({ message: 'Event has already passed.' });

    const spotsLeft = event.spots - event.bookedCount;
    if (tickets > spotsLeft)       return res.status(400).json({ message: `Only ${spotsLeft} spot(s) left.` });
    if (tickets > event.maxPerUser) return res.status(400).json({ message: `Max ${event.maxPerUser} tickets per user.` });

    // Check duplicate
    const existing = await Booking.findOne({ user: req.user._id, event: eventId });
    if (existing && existing.status !== 'cancelled') {
      return res.status(409).json({ message: 'You already have a booking for this event.' });
    }

    const amount  = event.price * tickets;
    const booking = await Booking.create({
      user: req.user._id, event: eventId, tickets, amount,
    });

    // Increment bookedCount atomically
    await Event.findByIdAndUpdate(eventId, { $inc: { bookedCount: tickets } });

    // In-app notification
    await Notification.create({
      user:    req.user._id,
      type:    'booking_confirmed',
      title:   'Booking confirmed!',
      message: `Your ${tickets} ticket(s) for "${event.title}" are confirmed.`,
      meta:    { eventId, bookingId: booking._id },
    });

    // Email notification (async, non-blocking)
    const { subject, html } = templates.bookingConfirmed(req.user, event, tickets);
    sendEmail(req.user.email, subject, html);

    // Warn if spots running low
    const newSpotsLeft = spotsLeft - tickets;
    if (newSpotsLeft > 0 && newSpotsLeft <= 10) {
      await Notification.create({
        user:    event.organizer,
        type:    'spots_low',
        title:   'Spots running low!',
        message: `"${event.title}" has only ${newSpotsLeft} spot(s) remaining.`,
        meta:    { eventId },
      });
    }

    await booking.populate('event', 'title date location price');
    res.status(201).json({ booking, message: 'Booking confirmed!' });
  } catch (err) { next(err); }
});

// ── GET /api/bookings/my ──────────────────────────────────────────────────────
router.get('/my', protect, async (req, res, next) => {
  try {
    const bookings = await Booking
      .find({ user: req.user._id })
      .populate('event', 'title category date location price image')
      .sort('-createdAt');
    res.json({ bookings });
  } catch (err) { next(err); }
});

// ── GET /api/bookings/:id ─────────────────────────────────────────────────────
router.get('/:id', protect, async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('event user');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.user._id.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    res.json({ booking });
  } catch (err) { next(err); }
});

// ── DELETE /api/bookings/:id  (cancel) ───────────────────────────────────────
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const booking = await Booking.findById(req.params.id).populate('event');
    if (!booking) return res.status(404).json({ message: 'Booking not found.' });
    if (booking.user.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Forbidden.' });
    }
    if (booking.status === 'cancelled') {
      return res.status(400).json({ message: 'Booking is already cancelled.' });
    }

    booking.status      = 'cancelled';
    booking.cancelledAt = new Date();
    booking.refundStatus = booking.amount > 0 ? 'pending' : 'none';
    await booking.save();

    // Release spots
    await Event.findByIdAndUpdate(booking.event._id, { $inc: { bookedCount: -booking.tickets } });

    // Notification
    await Notification.create({
      user:    req.user._id,
      type:    'booking_cancelled',
      title:   'Booking cancelled',
      message: `Your booking for "${booking.event.title}" has been cancelled.`,
      meta:    { eventId: booking.event._id, bookingId: booking._id },
    });

    const { subject, html } = templates.bookingCancelled(req.user, booking.event);
    sendEmail(req.user.email, subject, html);

    res.json({ message: 'Booking cancelled successfully.' });
  } catch (err) { next(err); }
});

module.exports = router;