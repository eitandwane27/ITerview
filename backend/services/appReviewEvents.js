const { EventEmitter } = require('node:events');

// Each open landing page subscribes until its connection closes.
module.exports = new EventEmitter().setMaxListeners(0);
