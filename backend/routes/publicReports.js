const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const {
  submitPublicReport,
  getPendingReports,
  updateReportStatus,
  receiveAnalysisResult,
  getReportStatus,
  getPublicReports,
} = require('../controllers/publicReportController');

// Submit a public video report
router.post('/', upload.fields([
  { name: 'video', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 },
]), submitPublicReport);

// Get all public reports
router.get('/', getPublicReports);

// Get pending reports (for Python agent to poll)
router.get('/pending', getPendingReports);

// Get status of a specific report
router.get('/:id/status', getReportStatus);

// Update analysis status (Python agent → backend)
router.post('/:id/status', updateReportStatus);

// Receive analysis result (Python agent → backend)
router.post('/:id/result', receiveAnalysisResult);

module.exports = router;
