const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
require('dotenv').config();
const { ethers } = require('ethers'); // ethers v5

const app = express();
const PORT = process.env.PORT || 3001;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', limiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression and logging
app.use(compression());
app.use(morgan('combined'));

// Routes
app.use('/api/assets', require('./routes/assets'));
app.use('/api/validators', require('./routes/validators'));
app.use('/api/transactions', require('./routes/transactions'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/ipfs', require('./routes/ipfs'));

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// ---------------------------------------------------------------------------
// Web3 assessment endpoint: reads public data from a deployed smart contract
// (USDC on Ethereum mainnet) through a public RPC provider.
// ---------------------------------------------------------------------------
const RPC_URLS = [
  process.env.RPC_URL,
  'https://eth.drpc.org',
  'https://1rpc.io/eth',
  'https://cloudflare-eth.com'
].filter(Boolean);

const USDC_ADDRESS = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
const ERC20_ABI = [
  'function name() view returns (string)',
  'function symbol() view returns (string)',
  'function decimals() view returns (uint8)',
  'function totalSupply() view returns (uint256)'
];

// Try each RPC in order and return the first one that responds.
async function getProvider() {
  for (const url of RPC_URLS) {
    try {
      const provider = new ethers.providers.StaticJsonRpcProvider(
        { url, timeout: 8000 },
        { name: 'homestead', chainId: 1 }
      );
      await provider.getBlockNumber();
      console.log('Using RPC:', url);
      return provider;
    } catch (err) {
      console.warn(`RPC failed: ${url} - ${err.message}`);
    }
  }
  throw new Error('All RPC endpoints failed');
}

app.get('/api/FizaApiTest', async (req, res) => {
  try {
    const provider = await getProvider();
    const contract = new ethers.Contract(USDC_ADDRESS, ERC20_ABI, provider);

    const [name, symbol, decimals, totalSupply, blockNumber] = await Promise.all([
      contract.name(),
      contract.symbol(),
      contract.decimals(),
      contract.totalSupply(),
      provider.getBlockNumber()
    ]);

    const data = {
      network: 'ethereum-mainnet',
      contract: USDC_ADDRESS,
      name,
      symbol,
      decimals,
      totalSupply: ethers.utils.formatUnits(totalSupply, decimals),
      blockNumber
    };

    console.log('FizaApiTest result:', data);
    res.json({ success: true, data });
  } catch (error) {
    console.error('FizaApiTest error:', error.message);
    res.status(502).json({
      success: false,
      error: 'Failed to fetch data from the blockchain',
      message: error.message
    });
  }
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Internal server error'
  });
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📊 Health check: http://localhost:${PORT}/api/health`);
});

module.exports = app;