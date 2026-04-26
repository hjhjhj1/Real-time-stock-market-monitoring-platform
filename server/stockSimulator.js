class StockSimulator {
  constructor() {
    this.stocks = this.initializeStocks();
    this.klineData = {};
    this.initializeKlineData();
  }

  initializeStocks() {
    return [
      { code: 'AAPL', name: '苹果公司', basePrice: 180.50, volatility: 0.02, price: 180.50, prevClose: 180.50 },
      { code: 'GOOGL', name: '谷歌', basePrice: 142.30, volatility: 0.025, price: 142.30, prevClose: 142.30 },
      { code: 'MSFT', name: '微软', basePrice: 415.80, volatility: 0.018, price: 415.80, prevClose: 415.80 },
      { code: 'AMZN', name: '亚马逊', basePrice: 178.70, volatility: 0.022, price: 178.70, prevClose: 178.70 },
      { code: 'TSLA', name: '特斯拉', basePrice: 170.20, volatility: 0.035, price: 170.20, prevClose: 170.20 },
      { code: 'NVDA', name: '英伟达', basePrice: 880.50, volatility: 0.028, price: 880.50, prevClose: 880.50 },
      { code: 'META', name: 'Meta', basePrice: 440.30, volatility: 0.024, price: 440.30, prevClose: 440.30 },
      { code: 'BABA', name: '阿里巴巴', basePrice: 78.50, volatility: 0.03, price: 78.50, prevClose: 78.50 }
    ];
  }

  initializeKlineData() {
    const now = Date.now();
    const interval = 60000; // 1分钟

    this.stocks.forEach(stock => {
      this.klineData[stock.code] = [];
      let currentPrice = stock.basePrice;
      
      // 生成过去24小时的K线数据
      for (let i = 1440; i >= 0; i--) {
        const time = now - (i * interval);
        const change = (Math.random() - 0.5) * stock.volatility * currentPrice;
        const open = currentPrice;
        currentPrice = Math.max(currentPrice + change, currentPrice * 0.5);
        const close = currentPrice;
        const high = Math.max(open, close) * (1 + Math.random() * 0.01);
        const low = Math.min(open, close) * (1 - Math.random() * 0.01);
        const volume = Math.floor(Math.random() * 1000000) + 100000;

        this.klineData[stock.code].push({
          time,
          open: Number(open.toFixed(2)),
          high: Number(high.toFixed(2)),
          low: Number(low.toFixed(2)),
          close: Number(close.toFixed(2)),
          volume
        });
      }
      
      stock.price = currentPrice;
    });
  }

  generateTick() {
    const timestamp = Date.now();
    const updates = [];

    this.stocks.forEach(stock => {
      const changePercent = (Math.random() - 0.5) * stock.volatility;
      const priceChange = stock.price * changePercent;
      const newPrice = Math.max(stock.price + priceChange, 0.01);
      const volume = Math.floor(Math.random() * 50000) + 5000;
      
      const prevPrice = stock.price;
      stock.price = Number(newPrice.toFixed(2));
      
      const change = stock.price - stock.prevClose;
      const changePercentTotal = (change / stock.prevClose) * 100;
      
      // 更新K线数据
      this.updateKline(stock.code, stock.price, volume);
      
      updates.push({
        code: stock.code,
        name: stock.name,
        price: stock.price,
        prevClose: stock.prevClose,
        change: Number(change.toFixed(2)),
        changePercent: Number(changePercentTotal.toFixed(2)),
        volume,
        timestamp
      });
    });

    return updates;
  }

  updateKline(stockCode, price, volume) {
    if (!this.klineData[stockCode]) {
      this.klineData[stockCode] = [];
    }

    const now = Date.now();
    const interval = 60000; // 1分钟
    const currentMinute = Math.floor(now / interval) * interval;
    
    const klineData = this.klineData[stockCode];
    const lastKline = klineData[klineData.length - 1];
    
    if (lastKline && lastKline.time === currentMinute) {
      // 更新当前K线
      lastKline.close = price;
      lastKline.high = Math.max(lastKline.high, price);
      lastKline.low = Math.min(lastKline.low, price);
      lastKline.volume += volume;
    } else {
      // 创建新K线
      const openPrice = lastKline ? lastKline.close : price;
      klineData.push({
        time: currentMinute,
        open: openPrice,
        high: Math.max(openPrice, price),
        low: Math.min(openPrice, price),
        close: price,
        volume
      });
      
      // 保留最近1440个K线（24小时）
      if (klineData.length > 1440) {
        klineData.shift();
      }
    }
  }

  getStockList() {
    return this.stocks.map(stock => {
      const change = stock.price - stock.prevClose;
      const changePercent = (change / stock.prevClose) * 100;
      
      return {
        code: stock.code,
        name: stock.name,
        price: stock.price,
        prevClose: stock.prevClose,
        change: Number(change.toFixed(2)),
        changePercent: Number(changePercent.toFixed(2))
      };
    });
  }

  getKlineData(stockCode, count = 100) {
    if (!this.klineData[stockCode]) {
      return [];
    }
    const data = this.klineData[stockCode];
    return data.slice(-count);
  }

  getStockInfo(stockCode) {
    const stock = this.stocks.find(s => s.code === stockCode);
    if (!stock) return null;
    
    const change = stock.price - stock.prevClose;
    const changePercent = (change / stock.prevClose) * 100;
    
    return {
      code: stock.code,
      name: stock.name,
      price: stock.price,
      prevClose: stock.prevClose,
      change: Number(change.toFixed(2)),
      changePercent: Number(changePercent.toFixed(2))
    };
  }
}

module.exports = StockSimulator;
