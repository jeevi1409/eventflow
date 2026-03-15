const mongoose = require('mongoose');

const bookingSchema = new mongoose.Schema({
  user:    { type: mongoose.Schema.Types.ObjectId, ref: 'User',  required: true },
  event:   { type: mongoose.Schema.Types.ObjectId, ref: 'Event', required: true },
  tickets: { type: Number, required: true, min: 1, max: 10 },
  amount:  { type: Number, required: true, min: 0 },
  status:  { type: String, enum: ['confirmed','attended','cancelled'], default: 'confirmed' },
  cancelledAt: Date,
  refundStatus: { type: String, enum: ['none','pending','processed'], default: 'none' },
}, { timestamps: true });

// Prevent duplicate bookings from same user for same event
bookingSchema.index({ user: 1, event: 1 }, { unique: true });
bookingSchema.index({ event: 1 });
bookingSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model('Booking', bookingSchema);