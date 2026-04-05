require('dotenv').config();

const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const { Server } = require('socket.io');

const { connectDB } = require('./config/db');
const alertRoutes = require('./routes/alerts');
const publicReportRoutes = require('./routes/publicReports');
const { initSocket } = require('./sockets/alertSocket');

const app = express();
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: process.env.FRONTEND_ORIGIN || '*',
    methods: ['GET', 'POST'],
    allowedHeaders: ['ngrok-skip-browser-warning'],
  },
});

// Make io accessible in controllers via req.app.get('io')
app.set('io', io);

// Middleware
app.use(cors({
  origin: '*',
  allowedHeaders: ['Content-Type', 'Authorization', 'ngrok-skip-browser-warning']
}));
app.use(express.json({ limit: '10mb' }));

// Serve thumbnails statically
app.use('/videos/thumbnails', express.static(path.join(__dirname, '../shared/video_storage/thumbnails')));

// Video streaming endpoint with Range request support
app.get('/videos/:filename', (req, res) => {
  const videoPath = path.join(__dirname, '../shared/video_storage', req.params.filename);
  const fs = require('fs');

  if (!fs.existsSync(videoPath)) {
    return res.status(404).json({ error: 'Video not found' });
  }

  const stat = fs.statSync(videoPath);
  const fileSize = stat.size;
  const ext = path.extname(req.params.filename).toLowerCase();

  // Determine content type
  const mimeTypes = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska',
    '.mov': 'video/quicktime',
  };
  const contentType = mimeTypes[ext] || 'video/mp4';

  const range = req.headers.range;

  if (range) {
    // Handle Range request (required for video seeking/playback)
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;
    const chunkSize = end - start + 1;

    const stream = fs.createReadStream(videoPath, { start, end });
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': contentType,
      'Access-Control-Allow-Origin': '*',
    });
    stream.pipe(res);
  } else {
    // No Range header — send full file
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Control-Allow-Origin': '*',
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(videoPath).pipe(res);
  }
});

// Routes
app.use('/api/alerts', alertRoutes);
app.use('/api/reports', publicReportRoutes);

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Socket.io
initSocket(io);

// Start
const PORT = process.env.PORT || 3001;
connectDB().then(() => {
  httpServer.listen(PORT, () => {
    console.log(`[server] Backend running on http://localhost:${PORT}`);
  });
});
