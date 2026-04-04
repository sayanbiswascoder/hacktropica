function initSocket(io) {
  io.on('connection', (socket) => {
    console.log(`[socket] Client connected: ${socket.id}`);
    socket.on('disconnect', () => {
      console.log(`[socket] Client disconnected: ${socket.id}`);
    });
  });
}

module.exports = { initSocket };
