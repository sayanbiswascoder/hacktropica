const Alert = require('../models/Alert');
const path = require('path');
const fs = require('fs');

/**
 * Handle public video report submission.
 * 1. Save the video  
 * 2. Create a pending alert
 * 3. Return the pending alert ID immediately
 * 4. The Python agent will pick it up via polling and analyze it
 */
const submitPublicReport = async (req, res) => {
  try {
    const io = req.app.get('io');
    const { reporter_name, description, event_category } = req.body;

    const videoFile = req.files?.video?.[0] || req.file;
    if (!videoFile) {
      return res.status(400).json({ error: 'Video file is required' });
    }

    console.log(`[publicReport] Received upload: ${videoFile.originalname} (${videoFile.size} bytes)`);

    const filename = videoFile.filename;
    const video_url = `${process.env.BASE_URL}/videos/${filename}`;

    // Handle optional thumbnail
    let thumbnail_url = '';
    const thumbFile = req.files?.thumbnail?.[0];
    if (thumbFile) {
      thumbnail_url = `${process.env.BASE_URL}/videos/thumbnails/${thumbFile.filename}`;
    }

    // Create alert with pending status — Python agent will analyze it
    const alert = await Alert.create({
      event_type: event_category || 'littering',
      summary: description || 'Public report - awaiting AI analysis',
      video_path: filename,
      video_url,
      timestamp: new Date(),
      confirmed_event: false,
      confidence_score: 0,
      source: 'public_report',
      reporter_name: reporter_name || 'Anonymous',
      reporter_description: description || '',
      analysis_status: 'pending',
      camera_id: 'PUBLIC_UPLOAD',
      thumbnail_url,
    });

    // Broadcast the pending report
    io.emit('new_alert', alert.toObject());

    console.log(`[publicReport] Alert ${alert._id} created with status=pending, waiting for Python agent`);

    return res.status(201).json({
      message: 'Report submitted successfully. AI analysis in progress.',
      alertId: alert._id,
      status: 'pending',
    });
  } catch (err) {
    console.error('[publicReport] submitPublicReport error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Get pending reports for Python agent to pick up.
 * Returns reports with analysis_status = 'pending'.
 */
const getPendingReports = async (req, res) => {
  try {
    const pending = await Alert.find({
      source: 'public_report',
      analysis_status: 'pending',
    })
      .sort({ timestamp: 1 })  // oldest first
      .limit(5)                 // process in batches
      .lean();

    return res.json(pending);
  } catch (err) {
    console.error('[publicReport] getPendingReports error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Update analysis status (called by Python agent when it starts analyzing).
 */
const updateReportStatus = async (req, res) => {
  try {
    const io = req.app.get('io');
    const { status } = req.body;
    const alertId = req.params.id;

    const validStatuses = ['pending', 'analyzing', 'completed', 'failed'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: `Invalid status. Must be one of: ${validStatuses.join(', ')}` });
    }

    await Alert.findByIdAndUpdate(alertId, { analysis_status: status });
    io.emit('analysis_update', { alertId, status });

    console.log(`[publicReport] Alert ${alertId} status updated to: ${status}`);
    return res.json({ success: true, status });
  } catch (err) {
    console.error('[publicReport] updateReportStatus error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Receive analysis result from Python agent.
 * Updates the alert with the full analysis result.
 */
const receiveAnalysisResult = async (req, res) => {
  try {
    const io = req.app.get('io');
    const alertId = req.params.id;
    const {
      status,
      confirmed_event,
      confidence_score,
      event_type,
      summary,
      reasoning,
      detection_stats,
    } = req.body;

    // Determine the final event type
    let finalEventType;
    if (event_type && event_type !== 'none') {
      finalEventType = event_type.toLowerCase();
    }

    const updateData = {
      analysis_status: status || 'completed',
      confirmed_event: !!confirmed_event,
      confidence_score: Math.min(1, Math.max(0, parseFloat(confidence_score) || 0)),
      summary: summary || 'Analysis complete',
      reasoning: reasoning || '',
    };

    if (finalEventType) {
      updateData.event_type = finalEventType;
    }

    // Store detection stats if provided
    if (detection_stats) {
      updateData.detection_stats = detection_stats;
    }

    const updatedAlert = await Alert.findByIdAndUpdate(alertId, updateData, { new: true });

    if (!updatedAlert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    // Broadcast the completed analysis
    io.emit('analysis_update', {
      alertId,
      status: 'completed',
      alert: updatedAlert.toObject(),
    });

    console.log(
      `[publicReport] Analysis result received for ${alertId}: ` +
      `${confirmed_event ? 'CONFIRMED' : 'NOT CONFIRMED'} ` +
      `(${(confidence_score * 100).toFixed(0)}%)`
    );

    return res.json({ success: true, alert: updatedAlert.toObject() });
  } catch (err) {
    console.error('[publicReport] receiveAnalysisResult error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Get analysis status for a specific report.
 */
const getReportStatus = async (req, res) => {
  try {
    const alert = await Alert.findById(req.params.id).lean();
    if (!alert) {
      return res.status(404).json({ error: 'Report not found' });
    }
    return res.json({
      alertId: alert._id,
      status: alert.analysis_status,
      confirmed: alert.confirmed_event,
      confidence: alert.confidence_score,
      event_type: alert.event_type,
      summary: alert.summary,
      reasoning: alert.reasoning,
    });
  } catch (err) {
    console.error('[publicReport] getReportStatus error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

/**
 * Get all public reports.
 */
const getPublicReports = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;

    const reports = await Alert.find({ source: 'public_report' })
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return res.json(reports);
  } catch (err) {
    console.error('[publicReport] getPublicReports error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = {
  submitPublicReport,
  getPendingReports,
  updateReportStatus,
  receiveAnalysisResult,
  getReportStatus,
  getPublicReports,
};
