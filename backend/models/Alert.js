const mongoose = require('mongoose');

const AlertSchema = new mongoose.Schema(
  {
    event_type: {
      type: String,
      enum: ['littering', 'violence', 'general'],
      required: true,
    },
    summary: {
      type: String,
      required: true,
    },
    confirmed_event: {
      type: Boolean,
      default: true,
    },
    video_path: {
      type: String,
      required: true,
    },
    video_url: {
      type: String,
      required: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
    camera_id: {
      type: String,
      default: 'CAM_01',
    },
    // --- Source tracking ---
    source: {
      type: String,
      enum: ['ai_detection', 'public_report'],
      default: 'ai_detection',
    },
    reporter_name: {
      type: String,
      default: '',
    },
    reporter_description: {
      type: String,
      default: '',
    },
    analysis_status: {
      type: String,
      enum: ['pending', 'analyzing', 'completed', 'failed'],
      default: 'completed',
    },
    // --- Enhanced fields for YOLO+LLM Fusion ---
    confidence_score: {
      type: Number,
      default: 0,
      min: 0,
      max: 1,
    },
    heuristic_scores: {
      separation: { type: Number, default: 0 },
      wrist_trajectory: { type: Number, default: 0 },
      sudden_appear: { type: Number, default: 0 },
      walkaway: { type: Number, default: 0 },
      no_dustbin: { type: Number, default: 0 },
      combined: { type: Number, default: 0 },
    },
    reasoning: {
      type: String,
      default: '',
    },
    thumbnail_url: {
      type: String,
      default: '',
    },
    gemini_raw: {
      type: mongoose.Schema.Types.Mixed,
    },
    detection_stats: {
      type: mongoose.Schema.Types.Mixed,
    },
  },
  { timestamps: true }
);

// Indexes for feed queries
AlertSchema.index({ timestamp: -1 });
AlertSchema.index({ event_type: 1, timestamp: -1 });
AlertSchema.index({ confidence_score: -1 });
AlertSchema.index({ source: 1, analysis_status: 1 });

module.exports = mongoose.model('Alert', AlertSchema);
