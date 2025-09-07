const express = require("express");
const cors = require("cors");
const dotenv = require("dotenv");
const fetch = require("node-fetch");
const fs = require("fs").promises;
const path = require("path");

dotenv.config();

const app = express();
app.use(cors({ origin: "http://localhost:3000" }));
app.use(express.json());

const PERPLEXITY_API = "https://api.perplexity.ai/chat/completions";
const API_KEY = process.env.PERPLEXITY_API_KEY;

const DATA_DIR = path.join(__dirname, 'data');
const PORTFOLIO_FILE = path.join(DATA_DIR, 'portfolio.json');
const HISTORY_FILE = path.join(DATA_DIR, 'search_history.json');
const FAVORITES_FILE = path.join(DATA_DIR, 'favorites.json');
const PRICE_CACHE_FILE = path.join(DATA_DIR, 'price_cache.json');
const SOCIAL_DATA_FILE = path.join(DATA_DIR, 'social_data.json');

async function initializeDataStorage() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    
    const files = [
      { path: PORTFOLIO_FILE, default: [] },
      { path: HISTORY_FILE, default: [] },
      { path: FAVORITES_FILE, default: [] },
      { path: PRICE_CACHE_FILE, default: {} },
      { path: SOCIAL_DATA_FILE, default: {} }
    ];

    for (const file of files) {
      try {
        await fs.access(file.path);
      } catch {
        await fs.writeFile(file.path, JSON.stringify(file.default, null, 2));
      }
    }
  } catch (error) {
    console.error('Error initializing data storage:', error);
  }
}

async function readJsonFile(filePath, defaultValue = []) {
  try {
    const data = await fs.readFile(filePath, 'utf8');
    return JSON.parse(data);
  } catch {
    return defaultValue;
  }
}

async function writeJsonFile(filePath, data) {
  try {
    await fs.writeFile(filePath, JSON.stringify(data, null, 2));
    return true;
  } catch (error) {
    console.error('Error writing file:', error);
    return false;
  }
}

function generateMockPriceData(coin, days = 30) {
  const data = [];
  let basePrice = Math.random() * 0.001 + 0.0001;
  
  for (let i = days; i >= 0; i--) {
    const date = new Date();
    date.setDate(date.getDate() - i);
    
    const volatility = 0.15; 
    const change = (Math.random() - 0.5) * volatility;
    basePrice *= (1 + change);
    
    data.push({
      date: date.toISOString(),
      price: Number(basePrice.toFixed(8)),
      volume: Math.random() * 2000000 + 500000,
      marketCap: basePrice * (Math.random() * 2000000000 + 500000000),
      timestamp: date.getTime()
    });
  }
  
  return data;
}

function generateSocialData(coin) {
  const platforms = ['Twitter', 'Reddit', 'Telegram', 'Discord', 'YouTube'];
  return platforms.map(platform => ({
    platform,
    sentiment: Math.floor(Math.random() * 40) + 40,
    mentions: Math.floor(Math.random() * 50000) + 5000,
    growth_24h: (Math.random() - 0.5) * 100, 
    influencer_mentions: Math.floor(Math.random() * 20),
    trending_score: Math.floor(Math.random() * 100)
  }));
}

function generateRiskMetrics(coin, marketCap) {
  const marketCapNum = parseFloat(marketCap?.replace(/[^0-9.]/g, '') || '0');
  let riskLevel = 'medium';
  
  if (marketCapNum < 10) riskLevel = 'high';
  else if (marketCapNum > 1000) riskLevel = 'low';

  return {
    overall_risk: riskLevel,
    volatility_score: Math.floor(Math.random() * 30) + 60, 
    liquidity_score: Math.floor(Math.random() * 40) + 30, 
    market_depth_score: Math.floor(Math.random() * 50) + 25,
    holder_concentration: Math.floor(Math.random() * 40) + 20, 
    audit_status: Math.random() > 0.3 ? 'verified' : 'unverified',
    smart_contract_risk: Math.floor(Math.random() * 100),
    team_transparency: Math.floor(Math.random() * 100)
  };
}

if (!API_KEY) {
  console.warn("⚠️  Missing PERPLEXITY_API_KEY in .env - using mock data");
}

app.get("/", (req, res) => {
  res.json({ 
    status: "✅ Advanced Memecoin Analyzer Backend running",
    endpoints: [
      "POST /api/analyze - Analyze a memecoin",
      "GET /api/portfolio - Get portfolio",
      "POST /api/portfolio - Add to portfolio",
      "PUT /api/portfolio/:id - Update portfolio item",
      "DELETE /api/portfolio/:id - Remove from portfolio",
      "GET /api/favorites - Get favorites",
      "POST /api/favorites - Add to favorites",
      "DELETE /api/favorites/:coin - Remove from favorites",
      "GET /api/history - Get search history",
      "POST /api/history - Add to search history",
      "GET /api/price/:coin - Get price history",
      "GET /api/social/:coin - Get social data",
      "GET /api/portfolio/performance - Get portfolio performance"
    ]
  });
});

app.post("/api/analyze", async (req, res) => {
  const { coin } = req.body;
  if (!coin || coin.trim() === "") {
    return res.status(400).json({ error: "coin required" });
  }

  const cleanCoin = coin.trim().toLowerCase();

  try {
    let analysisData = {};

    if (API_KEY) {
      const prompt = `
You are a comprehensive crypto analyst. Analyze the memecoin named "${coin}".
Return a JSON object EXACTLY with these keys:
{
  "market_cap_estimate": "<string with currency like '7.21B USD' or 'unknown'>",
  "current_price": "<current price in USD as string>",
  "social_trend_score": <number 0-100 or -1 if unknown>,
  "liquidity_estimate": "<'low', 'medium', 'high', or 'unknown'>",
  "risk_flags": ["<flags like 'high_volatility', 'low_liquidity', 'no_audit', 'whale_concentration'>"],
  "summary": "<comprehensive 2-3 sentence analysis>",
  "price_change_24h": <percentage change in 24h as number>,
  "volume_24h": "<24h trading volume as string>",
  "holder_count": <estimated number of holders>,
  "whale_concentration": <percentage held by top 10 holders>,
  "max_supply": "<max supply or 'unlimited'>",
  "circulating_supply": "<circulating supply>",
  "market_rank": <rank by market cap or null>
}
Provide real data where possible. If unavailable, use appropriate fallbacks.
`;

      const payload = {
        model: "sonar",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        max_tokens: 1000
      };

      const resp = await fetch(PERPLEXITY_API, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (resp.ok) {
        const data = await resp.json();
        const content = data?.choices?.[0]?.message?.content ?? JSON.stringify(data);
        
        try {
          analysisData = JSON.parse(content);
        } catch {
          analysisData = { error: "Failed to parse API response", raw: content };
        }
      }
    }

    if (!analysisData.market_cap_estimate) {
      const marketCapValue = (Math.random() * 10 + 0.1).toFixed(2);
      const marketCapUnit = Math.random() > 0.3 ? 'B' : 'M';
      
      analysisData = {
        market_cap_estimate: `${marketCapValue}${marketCapUnit} USD`,
        current_price: (Math.random() * 0.01 + 0.0001).toFixed(8),
        social_trend_score: Math.floor(Math.random() * 40) + 50,
        liquidity_estimate: ["low", "medium", "high"][Math.floor(Math.random() * 3)],
        risk_flags: ["high_volatility", "speculative", "meme_coin"].slice(0, Math.floor(Math.random() * 3) + 1),
        summary: `${coin} shows ${Math.random() > 0.5 ? 'strong' : 'moderate'} community engagement with ${Math.random() > 0.5 ? 'increasing' : 'stable'} social sentiment. Market dynamics indicate ${Math.random() > 0.5 ? 'high' : 'moderate'} volatility with active trading patterns.`,
        price_change_24h: (Math.random() - 0.5) * 40, 
        volume_24h: (Math.random() * 5000000 + 100000).toFixed(0),
        holder_count: Math.floor(Math.random() * 200000) + 10000,
        whale_concentration: Math.floor(Math.random() * 40) + 15,
        max_supply: Math.random() > 0.3 ? (Math.random() * 1000000000000).toFixed(0) : "unlimited",
        circulating_supply: (Math.random() * 500000000000).toFixed(0),
        market_rank: Math.floor(Math.random() * 2000) + 100
      };
    }

    const priceHistory = generateMockPriceData(cleanCoin);
    const socialData = generateSocialData(cleanCoin);
    const riskMetrics = generateRiskMetrics(cleanCoin, analysisData.market_cap_estimate);

    const cacheKey = cleanCoin;
    const priceCache = await readJsonFile(PRICE_CACHE_FILE, {});
    priceCache[cacheKey] = {
      ...analysisData,
      price_history: priceHistory,
      social_data: socialData,
      risk_metrics: riskMetrics,
      last_updated: new Date().toISOString()
    };
    await writeJsonFile(PRICE_CACHE_FILE, priceCache);

    const history = await readJsonFile(HISTORY_FILE, []);
    if (!history.find(h => h.coin === cleanCoin)) {
      history.unshift({ 
        coin: cleanCoin, 
        timestamp: new Date().toISOString(),
        display_name: coin 
      });
      await writeJsonFile(HISTORY_FILE, history.slice(0, 20)); 
    }

    res.json({
      ...analysisData,
      price_history: priceHistory.slice(-30),
      social_data: socialData,
      risk_metrics: riskMetrics,
      coin_name: coin,
      last_updated: new Date().toISOString()
    });

  } catch (err) {
    console.error('Analysis error:', err);
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/portfolio", async (req, res) => {
  try {
    const portfolio = await readJsonFile(PORTFOLIO_FILE, []);
    res.json(portfolio);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/portfolio", async (req, res) => {
  try {
    const { coin, amount, purchase_price, notes } = req.body;
    
    if (!coin || !amount || !purchase_price) {
      return res.status(400).json({ error: "coin, amount, and purchase_price required" });
    }

    const portfolio = await readJsonFile(PORTFOLIO_FILE, []);
    
    const newEntry = {
      id: Date.now(),
      coin: coin.toLowerCase(),
      display_name: coin,
      amount: parseFloat(amount),
      purchase_price: parseFloat(purchase_price),
      purchase_date: new Date().toISOString(),
      notes: notes || "",
      current_price: parseFloat(purchase_price), 
      last_updated: new Date().toISOString()
    };

    portfolio.push(newEntry);
    await writeJsonFile(PORTFOLIO_FILE, portfolio);
    
    res.json(newEntry);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.put("/api/portfolio/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const updates = req.body;
    
    const portfolio = await readJsonFile(PORTFOLIO_FILE, []);
    const index = portfolio.findIndex(item => item.id == id);
    
    if (index === -1) {
      return res.status(404).json({ error: "Portfolio item not found" });
    }
    
    portfolio[index] = { ...portfolio[index], ...updates, last_updated: new Date().toISOString() };
    await writeJsonFile(PORTFOLIO_FILE, portfolio);
    
    res.json(portfolio[index]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete("/api/portfolio/:id", async (req, res) => {
  try {
    const { id } = req.params;
    
    const portfolio = await readJsonFile(PORTFOLIO_FILE, []);
    const filteredPortfolio = portfolio.filter(item => item.id != id);
    
    if (portfolio.length === filteredPortfolio.length) {
      return res.status(404).json({ error: "Portfolio item not found" });
    }
    
    await writeJsonFile(PORTFOLIO_FILE, filteredPortfolio);
    res.json({ message: "Portfolio item deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/portfolio/performance", async (req, res) => {
  try {
    const portfolio = await readJsonFile(PORTFOLIO_FILE, []);
    
    if (portfolio.length === 0) {
      return res.json({
        total_invested: 0,
        current_value: 0,
        total_gains: 0,
        total_gains_percentage: 0,
        performance_history: [],
        holdings_breakdown: []
      });
    }

    let totalInvested = 0;
    let currentValue = 0;
    const holdingsBreakdown = [];

    for (const holding of portfolio) {
      const invested = holding.amount * holding.purchase_price;
      const current = holding.amount * (holding.current_price || holding.purchase_price);
      
      totalInvested += invested;
      currentValue += current;
      
      holdingsBreakdown.push({
        coin: holding.display_name,
        invested,
        current_value: current,
        gains: current - invested,
        gains_percentage: ((current - invested) / invested) * 100,
        amount: holding.amount,
        purchase_price: holding.purchase_price,
        current_price: holding.current_price || holding.purchase_price
      });
    }

    const totalGains = currentValue - totalInvested;
    const totalGainsPercentage = totalInvested > 0 ? (totalGains / totalInvested) * 100 : 0;

    const performanceHistory = [];
    for (let i = 30; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      
      const dayMultiplier = 1 + (Math.random() - 0.5) * 0.1;
      const historicalValue = currentValue * dayMultiplier;
      
      performanceHistory.push({
        date: date.toISOString().split('T')[0],
        portfolio_value: historicalValue,
        gains: historicalValue - totalInvested,
        gains_percentage: totalInvested > 0 ? ((historicalValue - totalInvested) / totalInvested) * 100 : 0
      });
    }

    res.json({
      total_invested: totalInvested,
      current_value: currentValue,
      total_gains: totalGains,
      total_gains_percentage: totalGainsPercentage,
      performance_history: performanceHistory,
      holdings_breakdown: holdingsBreakdown,
      best_performer: holdingsBreakdown.reduce((best, current) => 
        current.gains_percentage > best.gains_percentage ? current : best, 
        holdingsBreakdown[0] || null
      ),
      worst_performer: holdingsBreakdown.reduce((worst, current) => 
        current.gains_percentage < worst.gains_percentage ? current : worst, 
        holdingsBreakdown[0] || null
      )
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/favorites", async (req, res) => {
  try {
    const favorites = await readJsonFile(FAVORITES_FILE, []);
    res.json(favorites);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post("/api/favorites", async (req, res) => {
  try {
    const { coin } = req.body;
    if (!coin) {
      return res.status(400).json({ error: "coin required" });
    }

    const favorites = await readJsonFile(FAVORITES_FILE, []);
    const cleanCoin = coin.trim().toLowerCase();
    
    if (!favorites.find(f => f.coin === cleanCoin)) {
      favorites.push({ 
        coin: cleanCoin, 
        display_name: coin,
        added_date: new Date().toISOString() 
      });
      await writeJsonFile(FAVORITES_FILE, favorites);
    }
    
    res.json(favorites);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.delete("/api/favorites/:coin", async (req, res) => {
  try {
    const { coin } = req.params;
    const favorites = await readJsonFile(FAVORITES_FILE, []);
    const filteredFavorites = favorites.filter(f => f.coin !== coin.toLowerCase());
    
    await writeJsonFile(FAVORITES_FILE, filteredFavorites);
    res.json(filteredFavorites);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/history", async (req, res) => {
  try {
    const history = await readJsonFile(HISTORY_FILE, []);
    res.json(history);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/price/:coin", async (req, res) => {
  try {
    const { coin } = req.params;
    const { days = 30 } = req.query;
    
    const priceCache = await readJsonFile(PRICE_CACHE_FILE, {});
    const coinData = priceCache[coin.toLowerCase()];
    
    if (coinData && coinData.price_history) {
      const requestedDays = parseInt(days);
      const priceHistory = coinData.price_history.slice(-requestedDays);
      res.json(priceHistory);
    } else {
      const priceHistory = generateMockPriceData(coin, parseInt(days));
      res.json(priceHistory);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.get("/api/social/:coin", async (req, res) => {
  try {
    const { coin } = req.params;
    const priceCache = await readJsonFile(PRICE_CACHE_FILE, {});
    const coinData = priceCache[coin.toLowerCase()];
    
    if (coinData && coinData.social_data) {
      res.json(coinData.social_data);
    } else {
      const socialData = generateSocialData(coin);
      res.json(socialData);
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

initializeDataStorage();

const port = process.env.PORT || 5174;
app.listen(port, () =>
  console.log(`🚀 Advanced Memecoin Analyzer Server running at http://localhost:${port}`)
);