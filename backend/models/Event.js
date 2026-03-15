const mongoose = require('mongoose');

const eventSchema = new mongoose.Schema({
  title:       { type: String, required: true, trim: true, maxlength: 80 },
  description: { type: String, required: true, maxlength: 2000 },
  category:    { type: String, required: true, enum: ['tech','music','food','sports','art','other'] },
  date:        { type: Date,   required: true },
  endDate:     Date,
  location:    { type: String, required: true, trim: true },
  address:     String,
  price:       { type: Number, default: 0, min: 0 },
  spots:       { type: Number, required: true, min: 1 },
  bookedCount: { type: Number, default: 0 },
  maxPerUser:  { type: Number, default: 5 },
  tags:        [String],
  status:      { type: String, enum: ['draft','published','cancelled'], default: 'published' },
  organizer:   { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  image:       String,
}, { timestamps: true });

// Virtual: available spots
eventSchema.virtual('spotsLeft').get(function () {
  return Math.max(0, this.spots - this.bookedCount);
});

// Text search index
eventSchema.index({ title: 'text', description: 'text', tags: 'text' });
eventSchema.index({ date: 1, status: 1 });
eventSchema.index({ category: 1 });

module.exports = mongoose.model('Event', eventSchema);
