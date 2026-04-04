const Alert = require('../models/Alert');

const createAlert = async (req, res) => {
  try {
    const io = req.app.get('io');
    const { event_type, summary, timestamp, confidence_score, heuristic_scores, reasoning } = req.body;

    // Video file is required
    const videoFile = req.files?.video?.[0] || req.file;
    if (!videoFile) {
      return res.status(400).json({ error: 'Video file is required' });
    }

    const filename = videoFile.filename;
    const video_url = `${process.env.BASE_URL}/videos/${filename}`;

    // Handle optional thumbnail
    let thumbnail_url = '';
    const thumbFile = req.files?.thumbnail?.[0];
    if (thumbFile) {
      thumbnail_url = `${process.env.BASE_URL}/videos/thumbnails/${thumbFile.filename}`;
    }

    // Parse heuristic scores from JSON string
    let parsedHeuristics = {};
    if (heuristic_scores) {
      try {
        parsedHeuristics = typeof heuristic_scores === 'string'
          ? JSON.parse(heuristic_scores)
          : heuristic_scores;
      } catch (e) {
        console.warn('[alertController] Could not parse heuristic_scores:', e.message);
      }
    }

    const alert = await Alert.create({
      event_type: event_type.toLowerCase(),
      summary,
      video_path: filename,
      video_url,
      timestamp: timestamp ? new Date(timestamp) : new Date(),
      confirmed_event: true,
      confidence_score: parseFloat(confidence_score) || 0,
      heuristic_scores: parsedHeuristics,
      reasoning: reasoning || '',
      thumbnail_url,
    });

    // Broadcast to all connected frontend clients
    io.emit('new_alert', alert.toObject());

    return res.status(201).json(alert);
  } catch (err) {
    console.error('[alertController] createAlert error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

const getAlerts = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const filter = {};

    if (req.query.event_type) {
      filter.event_type = req.query.event_type.toLowerCase();
    }

    const alerts = await Alert.find(filter)
      .sort({ timestamp: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return res.json(alerts);
  } catch (err) {
    console.error('[alertController] getAlerts error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

// Stats endpoint for dashboard charts
const getStats = async (req, res) => {
  try {
    const [totalAlerts, violenceCount, litteringCount, avgConfidence, hourlyData] = await Promise.all([
      Alert.countDocuments(),
      Alert.countDocuments({ event_type: 'violence' }),
      Alert.countDocuments({ event_type: 'littering' }),
      Alert.aggregate([
        { $group: { _id: null, avg: { $avg: '$confidence_score' } } }
      ]),
      Alert.aggregate([
        {
          $group: {
            _id: {
              hour: { $hour: '$timestamp' },
              event_type: '$event_type',
            },
            count: { $sum: 1 },
            avgConfidence: { $avg: '$confidence_score' },
          },
        },
        { $sort: { '_id.hour': 1 } },
      ]),
    ]);

    return res.json({
      totalAlerts,
      violenceCount,
      litteringCount,
      avgConfidence: avgConfidence[0]?.avg || 0,
      hourlyData,
    });
  } catch (err) {
    console.error('[alertController] getStats error:', err.message);
    return res.status(500).json({ error: 'Internal server error' });
  }
};

module.exports = { createAlert, getAlerts, getStats };
