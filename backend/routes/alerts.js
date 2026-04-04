const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const { createAlert, getAlerts, getStats } = require('../controllers/alertController');

// Accept both video and optional thumbnail
router.post('/', upload.fields([
  { name: 'video', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 },
]), createAlert);

router.get('/', getAlerts);
router.get('/stats', getStats);

module.exports = router;
