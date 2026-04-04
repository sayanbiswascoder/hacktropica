const multer = require('multer');
const path = require('path');
const fs = require('fs');

const videoDir = path.join(__dirname, '../../shared/video_storage');
const thumbDir = path.join(__dirname, '../../shared/video_storage/thumbnails');

// Ensure directories exist
fs.mkdirSync(videoDir, { recursive: true });
fs.mkdirSync(thumbDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'thumbnail') {
      cb(null, thumbDir);
    } else {
      cb(null, videoDir);
    }
  },
  filename: (req, file, cb) => {
    const eventType = (req.body.event_type || req.body.event_category || 'unknown').toLowerCase();
    const timestamp = Date.now();

    if (file.fieldname === 'thumbnail') {
      cb(null, `thumb_${eventType}_${timestamp}.jpg`);
    } else {
      // Preserve original extension so OpenCV can read the file correctly
      const ext = path.extname(file.originalname).toLowerCase() || '.mp4';
      cb(null, `${eventType}_${timestamp}${ext}`);
    }
  },
});

const allowedMimeTypes = [
  'video/mp4', 'video/webm', 'video/x-msvideo', 'video/x-matroska', 'video/quicktime',
  'image/jpeg', 'image/png',
];

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 MB for public uploads
  fileFilter: (req, file, cb) => {
    if (allowedMimeTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported file type. Accepted: MP4, WebM, AVI, MKV, MOV, JPG, PNG'));
    }
  },
});

module.exports = upload;
