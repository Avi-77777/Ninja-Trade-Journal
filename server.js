// Trade Journal API Backend - Fixed for Railway
const express = require('express');
const bodyParser = require('body-parser');
const cors = require('cors');
const mongoose = require('mongoose');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));

// MongoDB Connection
const connectDB = async () => {
  try {
    const mongoURI = process.env.MONGODB_URI || process.env.MONGO_URL || 'mongodb://localhost:27017/tradejournal';
    await mongoose.connect(mongoURI);
    console.log('MongoDB Connected Successfully');
  } catch (err) {
    console.error('MongoDB Connection Error:', err);
    setTimeout(connectDB, 5000);
  }
};

connectDB();

// Trade Schema
const tradeSchema = new mongoose.Schema({
  tradeId: { type: String, required: true, unique: true },
  orderId: String,
  instrument: { type: String, required: true },
  action: { type: String, enum: ['Buy', 'Sell', 'BuyToCover', 'SellShort'], required: true },
  quantity: { type: Number, required: true },
  price: { type: Number, required: true },
  time: { type: Date, default: Date.now },
  marketPosition: String,
  commission: Number,
  account: String,
  orderType: String,
  executionType: String,
  isEntry: Boolean,
  isExit: Boolean,
  
  entryPrice: Number,
  exitPrice: Number,
  pnl: Number,
  setup: [String],
  mistakes: [String],
  emotions: [String],
  notes: String,
  screenshots: [String],
  
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const Trade = mongoose.model('Trade', tradeSchema);

// Position Closed Schema
const positionClosedSchema = new mongoose.Schema({
  instrument: { type: String, required: true },
  averagePrice: Number,
  quantity: Number,
  unrealizedPnL: Number,
  account: String,
  closedTime: { type: Date, default: Date.now },
  trades: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Trade' }],
  createdAt: { type: Date, default: Date.now }
});

const PositionClosed = mongoose.model('PositionClosed', positionClosedSchema);

// Health check
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'ok', 
    timestamp: new Date().toISOString(),
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

// Get all trades
app.get('/api/trades', async (req, res) => {
  try {
    const { account, instrument, startDate, endDate, limit = 100 } = req.query;
    
    let query = {};
    if (account) query.account = account;
    if (instrument) query.instrument = new RegExp(instrument, 'i');
    if (startDate || endDate) {
      query.time = {};
      if (startDate) query.time.$gte = new Date(startDate);
      if (endDate) query.time.$lte = new Date(endDate);
    }
    
    const trades = await Trade.find(query)
      .sort({ time: -1 })
      .limit(parseInt(limit));
    
    res.json({
      success: true,
      count: trades.length,
      trades
    });
  } catch (error) {
    console.error('Error fetching trades:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get single trade
app.get('/api/trades/:tradeId', async (req, res) => {
  try {
    const trade = await Trade.findOne({ tradeId: req.params.tradeId });
    
    if (!trade) {
      return res.status(404).json({ success: false, error: 'Trade not found' });
    }
    
    res.json({ success: true, trade });
  } catch (error) {
    console.error('Error fetching trade:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Create new trade (from NinjaTrader)
app.post('/api/trades', async (req, res) => {
  try {
    const tradeData = req.body;
    
    let trade = await Trade.findOne({ tradeId: tradeData.tradeId });
    
    if (trade) {
      Object.assign(trade, tradeData);
      trade.updatedAt = new Date();
      await trade.save();
    } else {
      trade = new Trade(tradeData);
      await trade.save();
    }
    
    console.log('Trade saved:', trade.tradeId);
    res.json({ success: true, trade });
  } catch (error) {
    console.error('Error creating trade:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Update trade (add tags, notes, etc.)
app.put('/api/trades/:tradeId', async (req, res) => {
  try {
    const { setup, mistakes, emotions, notes, pnl, entryPrice, exitPrice } = req.body;
    
    const trade = await Trade.findOne({ tradeId: req.params.tradeId });
    
    if (!trade) {
      return res.status(404).json({ success: false, error: 'Trade not found' });
    }
    
    if (setup) trade.setup = setup;
    if (mistakes) trade.mistakes = mistakes;
    if (emotions) trade.emotions = emotions;
    if (notes !== undefined) trade.notes = notes;
    if (pnl !== undefined) trade.pnl = pnl;
    if (entryPrice) trade.entryPrice = entryPrice;
    if (exitPrice) trade.exitPrice = exitPrice;
    
    trade.updatedAt = new Date();
    await trade.save();
    
    res.json({ success: true, trade });
  } catch (error) {
    console.error('Error updating trade:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete trade
app.delete('/api/trades/:tradeId', async (req, res) => {
  try {
    const trade = await Trade.findOneAndDelete({ tradeId: req.params.tradeId });
    
    if (!trade) {
      return res.status(404).json({ success: false, error: 'Trade not found' });
    }
    
    res.json({ success: true, message: 'Trade deleted' });
  } catch (error) {
    console.error('Error deleting trade:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Position closed endpoint
app.post('/api/trades/position-closed', async (req, res) => {
  try {
    const positionData = req.body;
    
    const position = new PositionClosed(positionData);
    await position.save();
    
    console.log('Position closed saved:', position.instrument);
    res.json({ success: true, position });
  } catch (error) {
    console.error('Error saving position:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get statistics
app.get('/api/stats', async (req, res) => {
  try {
    const { account, startDate, endDate } = req.query;
    
    let query = {};
    if (account) query.account = account;
    if (startDate || endDate) {
      query.time = {};
      if (startDate) query.time.$gte = new Date(startDate);
      if (endDate) query.time.$lte = new Date(endDate);
    }
    
    const trades = await Trade.find(query);
    
    const stats = {
      totalTrades: trades.length,
      wins: trades.filter(t => t.pnl > 0).length,
      losses: trades.filter(t => t.pnl < 0).length,
      breakeven: trades.filter(t => t.pnl === 0).length,
      totalPnL: trades.reduce((sum, t) => sum + (t.pnl || 0), 0),
      avgWin: 0,
      avgLoss: 0,
      winRate: 0,
      profitFactor: 0,
      largestWin: 0,
      largestLoss: 0
    };
    
    const wins = trades.filter(t => t.pnl > 0);
    const losses = trades.filter(t => t.pnl < 0);
    
    if (wins.length > 0) {
      stats.avgWin = wins.reduce((sum, t) => sum + t.pnl, 0) / wins.length;
      stats.largestWin = Math.max(...wins.map(t => t.pnl));
    }
    
    if (losses.length > 0) {
      stats.avgLoss = losses.reduce((sum, t) => sum + t.pnl, 0) / losses.length;
      stats.largestLoss = Math.min(...losses.map(t => t.pnl));
    }
    
    if (stats.totalTrades > 0) {
      stats.winRate = (stats.wins / stats.totalTrades) * 100;
    }
    
    const totalWins = wins.reduce((sum, t) => sum + t.pnl, 0);
    const totalLosses = Math.abs(losses.reduce((sum, t) => sum + t.pnl, 0));
    if (totalLosses > 0) {
      stats.profitFactor = totalWins / totalLosses;
    }
    
    res.json({ success: true, stats });
  } catch (error) {
    console.error('Error calculating stats:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get trades by setup tag
app.get('/api/trades/setup/:setupTag', async (req, res) => {
  try {
    const trades = await Trade.find({ setup: req.params.setupTag })
      .sort({ time: -1 });
    
    res.json({ success: true, count: trades.length, trades });
  } catch (error) {
    console.error('Error fetching trades by setup:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get trades by mistake tag
app.get('/api/trades/mistake/:mistakeTag', async (req, res) => {
  try {
    const trades = await Trade.find({ mistakes: req.params.mistakeTag })
      .sort({ time: -1 });
    
    res.json({ success: true, count: trades.length, trades });
  } catch (error) {
    console.error('Error fetching trades by mistake:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get trades by emotion tag
app.get('/api/trades/emotion/:emotionTag', async (req, res) => {
  try {
    const trades = await Trade.find({ emotions: req.params.emotionTag })
      .sort({ time: -1 });
    
    res.json({ success: true, count: trades.length, trades });
  } catch (error) {
    console.error('Error fetching trades by emotion:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Get tag statistics
app.get('/api/tags/stats', async (req, res) => {
  try {
    const trades = await Trade.find({});
    
    const setupStats = {};
    const mistakeStats = {};
    const emotionStats = {};
    
    trades.forEach(trade => {
      if (trade.setup) {
        trade.setup.forEach(tag => {
          if (!setupStats[tag]) {
            setupStats[tag] = { count: 0, totalPnL: 0, wins: 0, losses: 0 };
          }
          setupStats[tag].count++;
          setupStats[tag].totalPnL += trade.pnl || 0;
          if (trade.pnl > 0) setupStats[tag].wins++;
          if (trade.pnl < 0) setupStats[tag].losses++;
        });
      }
      
      if (trade.mistakes) {
        trade.mistakes.forEach(tag => {
          if (!mistakeStats[tag]) {
            mistakeStats[tag] = { count: 0, totalPnL: 0 };
          }
          mistakeStats[tag].count++;
          mistakeStats[tag].totalPnL += trade.pnl || 0;
        });
      }
      
      if (trade.emotions) {
        trade.emotions.forEach(tag => {
          if (!emotionStats[tag]) {
            emotionStats[tag] = { count: 0, totalPnL: 0, wins: 0, losses: 0 };
          }
          emotionStats[tag].count++;
          emotionStats[tag].totalPnL += trade.pnl || 0;
          if (trade.pnl > 0) emotionStats[tag].wins++;
          if (trade.pnl < 0) emotionStats[tag].losses++;
        });
      }
    });
    
    Object.keys(setupStats).forEach(tag => {
      setupStats[tag].winRate = setupStats[tag].count > 0 
        ? (setupStats[tag].wins / setupStats[tag].count) * 100 
        : 0;
    });
    
    Object.keys(emotionStats).forEach(tag => {
      emotionStats[tag].winRate = emotionStats[tag].count > 0 
        ? (emotionStats[tag].wins / emotionStats[tag].count) * 100 
        : 0;
    });
    
    res.json({
      success: true,
      setupStats,
      mistakeStats,
      emotionStats
    });
  } catch (error) {
    console.error('Error calculating tag stats:', error);
    res.status(500).json({ success: false, error: error.message });
  }
});

// Start server
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Trade Journal API running on port ${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/api/health`);
});
