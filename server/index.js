const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
const StockSimulator = require('./stockSimulator');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

const stockSimulator = new StockSimulator();

// 存储每个客户端订阅的股票
const clientSubscriptions = new Map();

// 静态文件服务
app.use(express.static(path.join(__dirname, '../public')));

// API 接口
app.get('/api/stocks', (req, res) => {
  res.json(stockSimulator.getStockList());
});

app.get('/api/kline/:code', (req, res) => {
  const code = req.params.code.toUpperCase();
  const count = parseInt(req.query.count) || 100;
  const klineData = stockSimulator.getKlineData(code, count);
  res.json(klineData);
});

// WebSocket 连接处理
wss.on('connection', (ws) => {
  console.log('新客户端连接');
  
  // 初始化客户端订阅列表
  clientSubscriptions.set(ws, new Set());
  
  // 发送初始股票列表
  const stockList = stockSimulator.getStockList();
  ws.send(JSON.stringify({
    type: 'stockList',
    data: stockList
  }));
  
  // 处理客户端消息
  ws.on('message', (message) => {
    try {
      const data = JSON.parse(message);
      handleClientMessage(ws, data);
    } catch (error) {
      console.error('消息解析错误:', error);
    }
  });
  
  // 处理断开连接
  ws.on('close', () => {
    console.log('客户端断开连接');
    clientSubscriptions.delete(ws);
  });
  
  ws.on('error', (error) => {
    console.error('WebSocket 错误:', error);
  });
});

// 处理客户端消息
function handleClientMessage(ws, data) {
  const { type, code } = data;
  const subscriptions = clientSubscriptions.get(ws);
  
  if (!subscriptions) return;
  
  switch (type) {
    case 'subscribe':
      if (code) {
        subscriptions.add(code.toUpperCase());
        console.log(`订阅股票: ${code}`);
        
        // 发送当前股票信息
        const stockInfo = stockSimulator.getStockInfo(code.toUpperCase());
        if (stockInfo) {
          ws.send(JSON.stringify({
            type: 'stockUpdate',
            data: stockInfo
          }));
        }
        
        // 发送K线数据
        const klineData = stockSimulator.getKlineData(code.toUpperCase(), 100);
        ws.send(JSON.stringify({
          type: 'klineData',
          code: code.toUpperCase(),
          data: klineData
        }));
      }
      break;
      
    case 'unsubscribe':
      if (code) {
        subscriptions.delete(code.toUpperCase());
        console.log(`取消订阅股票: ${code}`);
      }
      break;
      
    case 'getKline':
      if (code) {
        const klineData = stockSimulator.getKlineData(code.toUpperCase(), 100);
        ws.send(JSON.stringify({
          type: 'klineData',
          code: code.toUpperCase(),
          data: klineData
        }));
      }
      break;
      
    default:
      console.log('未知消息类型:', type);
  }
}

// 定时生成股票行情数据并推送给订阅的客户端
setInterval(() => {
  const updates = stockSimulator.generateTick();
  
  // 遍历所有客户端，推送他们订阅的股票数据
  clientSubscriptions.forEach((subscriptions, ws) => {
    if (ws.readyState === WebSocket.OPEN) {
      const relevantUpdates = updates.filter(update => 
        subscriptions.has(update.code)
      );
      
      if (relevantUpdates.length > 0) {
        ws.send(JSON.stringify({
          type: 'marketData',
          data: relevantUpdates
        }));
        
        // 同时推送每个股票的K线更新
        relevantUpdates.forEach(update => {
          const klineData = stockSimulator.getKlineData(update.code, 1);
          if (klineData.length > 0) {
            ws.send(JSON.stringify({
              type: 'klineUpdate',
              code: update.code,
              data: klineData[0]
            }));
          }
        });
      }
    }
  });
}, 1000); // 每秒推送一次

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`服务器运行在 http://localhost:${PORT}`);
  console.log(`WebSocket 服务器运行在 ws://localhost:${PORT}`);
});
