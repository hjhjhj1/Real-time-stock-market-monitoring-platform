class StockApp {
  constructor() {
    this.ws = null;
    this.stocks = [];
    this.selectedStock = null;
    this.chart = null;
    this.candlestickSeries = null;
    this.currentKlinePeriod = 100;
    
    this.favorites = this.loadFromStorage('favorites') || [];
    this.alerts = this.loadFromStorage('alerts') || [];
    this.portfolio = this.loadFromStorage('portfolio') || { balance: 1000000, holdings: [] };
    this.tradeHistory = this.loadFromStorage('tradeHistory') || [];
    
    this.subscriptions = new Set();
    this.triggeredAlerts = new Set();
    
    this.init();
  }

  init() {
    this.initWebSocket();
    this.initEventListeners();
    this.updateUI();
    this.requestNotificationPermission();
  }

  loadFromStorage(key) {
    try {
      const data = localStorage.getItem(key);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      console.error(`加载 ${key} 失败:`, error);
      return null;
    }
  }

  saveToStorage(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch (error) {
      console.error(`保存 ${key} 失败:`, error);
    }
  }

  initWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}`;
    
    this.ws = new WebSocket(wsUrl);
    
    this.ws.onopen = () => {
      console.log('WebSocket 连接成功');
      this.resubscribe();
    };
    
    this.ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        this.handleWebSocketMessage(data);
      } catch (error) {
        console.error('解析 WebSocket 消息失败:', error);
      }
    };
    
    this.ws.onclose = () => {
      console.log('WebSocket 连接断开，尝试重连...');
      setTimeout(() => this.initWebSocket(), 3000);
    };
    
    this.ws.onerror = (error) => {
      console.error('WebSocket 错误:', error);
    };
  }

  handleWebSocketMessage(data) {
    switch (data.type) {
      case 'stockList':
        this.stocks = data.data;
        this.renderStockList();
        this.updateDropdowns();
        break;
        
      case 'marketData':
        this.handleMarketData(data.data);
        break;
        
      case 'klineData':
        this.handleKlineData(data.code, data.data);
        break;
        
      case 'klineUpdate':
        this.handleKlineUpdate(data.code, data.data);
        break;
        
      case 'stockUpdate':
        this.handleStockUpdate(data.data);
        break;
    }
  }

  handleMarketData(data) {
    data.forEach(stock => {
      const existingStock = this.stocks.find(s => s.code === stock.code);
      if (existingStock) {
        Object.assign(existingStock, stock);
      }
      this.updateStockInList(stock);
      this.checkAlerts(stock);
    });
    
    this.updatePortfolioValues();
  }

  handleKlineData(code, data) {
    if (this.selectedStock && this.selectedStock.code === code && this.isValidKlineDataArray(data)) {
      this.renderKlineChart(data);
    }
  }

  handleKlineUpdate(code, data) {
    if (this.selectedStock && this.selectedStock.code === code && this.candlestickSeries && this.isValidKlineData(data)) {
      const formattedData = this.formatKlineData(data);
      if (formattedData) {
        this.candlestickSeries.update(formattedData);
      }
    }
  }

  isValidKlineDataArray(data) {
    if (!data || !Array.isArray(data) || data.length === 0) {
      return false;
    }
    return data.every(item => this.isValidKlineData(item));
  }

  isValidKlineData(item) {
    if (!item || typeof item !== 'object') {
      return false;
    }
    
    const requiredFields = ['time', 'open', 'high', 'low', 'close'];
    return requiredFields.every(field => {
      const value = item[field];
      return value !== null && value !== undefined && typeof value === 'number' && !isNaN(value);
    });
  }

  formatKlineData(item) {
    if (!this.isValidKlineData(item)) {
      return null;
    }
    
    return {
      time: item.time / 1000,
      open: item.open,
      high: item.high,
      low: item.low,
      close: item.close,
    };
  }

  handleStockUpdate(data) {
    const existingStock = this.stocks.find(s => s.code === data.code);
    if (existingStock) {
      Object.assign(existingStock, data);
    }
  }

  subscribe(stockCode) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'subscribe', code: stockCode }));
      this.subscriptions.add(stockCode);
    }
  }

  unsubscribe(stockCode) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'unsubscribe', code: stockCode }));
      this.subscriptions.delete(stockCode);
    }
  }

  resubscribe() {
    this.subscriptions.forEach(code => this.subscribe(code));
  }

  initEventListeners() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', (e) => this.switchTab(e.target.dataset.tab));
    });

    document.getElementById('buyBtn').addEventListener('click', () => {
      if (this.selectedStock) {
        this.openTradeModal('buy', this.selectedStock);
      }
    });

    document.getElementById('addFavoriteBtn').addEventListener('click', () => {
      if (this.selectedStock && !this.isFavorite(this.selectedStock.code)) {
        this.addFavorite(this.selectedStock);
      }
    });

    document.getElementById('addFavoriteStockBtn').addEventListener('click', () => {
      this.openAddFavoriteModal();
    });

    document.getElementById('confirmAddFavoriteBtn').addEventListener('click', () => {
      const select = document.getElementById('favoriteStockSelect');
      const code = select.value;
      const stock = this.stocks.find(s => s.code === code);
      if (stock) {
        this.addFavorite(stock);
        this.closeAddFavoriteModal();
      }
    });

    document.getElementById('addAlertBtn').addEventListener('click', () => {
      this.openAddAlertModal();
    });

    document.getElementById('confirmAddAlertBtn').addEventListener('click', () => {
      this.addAlert();
    });

    document.getElementById('tradeQuantity').addEventListener('input', () => {
      this.updateTradeEstimate();
    });

    document.getElementById('tradeConfirmBtn').addEventListener('click', () => {
      this.executeTrade();
    });

    document.querySelectorAll('.kline-period-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const period = parseInt(e.target.dataset.period);
        this.setKlinePeriod(period);
      });
    });

    document.getElementById('notificationBtn').addEventListener('click', () => {
      this.requestNotificationPermission();
    });
  }

  switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.classList.remove('tab-active');
      if (btn.dataset.tab === tabName) {
        btn.classList.add('tab-active');
      }
    });

    document.querySelectorAll('.tab-content').forEach(content => {
      content.classList.add('hidden');
    });

    document.getElementById(`${tabName}Tab`).classList.remove('hidden');

    if (tabName === 'favorites') {
      this.renderFavorites();
    } else if (tabName === 'alerts') {
      this.renderAlerts();
    } else if (tabName === 'portfolio') {
      this.renderPortfolio();
    } else if (tabName === 'history') {
      this.renderTradeHistory();
    }
  }

  renderStockList() {
    const container = document.getElementById('stockList');
    container.innerHTML = '';

    this.stocks.forEach(stock => {
      const isSelected = this.selectedStock && this.selectedStock.code === stock.code;
      
      const price = typeof stock.price === 'number' ? stock.price : 0;
      const change = typeof stock.change === 'number' ? stock.change : 0;
      const changePercent = typeof stock.changePercent === 'number' ? stock.changePercent : 0;
      
      const changeClass = changePercent >= 0 ? 'stock-up' : 'stock-down';
      const changeSign = changePercent >= 0 ? '+' : '';
      
      const item = document.createElement('div');
      item.className = `p-3 rounded-lg cursor-pointer transition-colors ${
        isSelected ? 'bg-blue-50 border border-blue-200' : 'bg-gray-50 hover:bg-gray-100'
      }`;
      item.innerHTML = `
        <div class="flex items-center justify-between">
          <div>
            <div class="font-semibold text-gray-800">${stock.code}</div>
            <div class="text-sm text-gray-500">${stock.name}</div>
          </div>
          <div class="text-right">
            <div class="font-bold ${changeClass}">${price.toFixed(2)}</div>
            <div class="text-sm ${changeClass}">
              ${changeSign}${change.toFixed(2)} (${changeSign}${changePercent.toFixed(2)}%)
            </div>
          </div>
        </div>
      `;
      
      item.addEventListener('click', () => this.selectStock(stock));
      container.appendChild(item);
    });
  }

  selectStock(stock) {
    if (this.selectedStock && this.selectedStock.code !== stock.code) {
      if (!this.isFavorite(this.selectedStock.code)) {
        this.unsubscribe(this.selectedStock.code);
      }
    }

    this.selectedStock = stock;
    this.subscribe(stock.code);
    
    this.updateSelectedStockUI();
    this.renderStockList();
  }

  updateSelectedStockUI() {
    if (!this.selectedStock) return;

    const stock = this.selectedStock;
    document.getElementById('currentStockName').textContent = `${stock.name} (${stock.code})`;
    
    const infoDiv = document.getElementById('currentStockInfo');
    infoDiv.classList.remove('hidden');
    
    const changeClass = stock.changePercent >= 0 ? 'stock-up' : 'stock-down';
    const changeSign = stock.changePercent >= 0 ? '+' : '';
    
    document.getElementById('currentPrice').textContent = `¥${stock.price.toFixed(2)}`;
    document.getElementById('currentPrice').className = `text-xl font-bold ${changeClass}`;
    document.getElementById('currentChange').textContent = `${changeSign}${stock.change.toFixed(2)} (${changeSign}${stock.changePercent.toFixed(2)}%)`;
    document.getElementById('currentChange').className = `text-sm ${changeClass}`;

    const addFavoriteBtn = document.getElementById('addFavoriteBtn');
    if (this.isFavorite(stock.code)) {
      addFavoriteBtn.classList.add('hidden');
    } else {
      addFavoriteBtn.classList.remove('hidden');
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'getKline', code: stock.code }));
    }
  }

  updateStockInList(stock) {
    const infoDiv = document.getElementById('currentStockInfo');
    if (this.selectedStock && this.selectedStock.code === stock.code && !infoDiv.classList.contains('hidden')) {
      const changeClass = stock.changePercent >= 0 ? 'stock-up' : 'stock-down';
      const changeSign = stock.changePercent >= 0 ? '+' : '';
      
      document.getElementById('currentPrice').textContent = `¥${stock.price.toFixed(2)}`;
      document.getElementById('currentPrice').className = `text-xl font-bold ${changeClass}`;
      document.getElementById('currentChange').textContent = `${changeSign}${stock.change.toFixed(2)} (${changeSign}${stock.changePercent.toFixed(2)}%)`;
      document.getElementById('currentChange').className = `text-sm ${changeClass}`;
    }
  }

  renderKlineChart(data) {
    if (!this.isValidKlineDataArray(data)) {
      console.warn('K线数据无效或为空，跳过渲染');
      return;
    }

    const container = document.getElementById('klineChart');
    
    if (!this.chart) {
      this.chart = LightweightCharts.createChart(container, {
        width: container.clientWidth,
        height: container.clientHeight,
        layout: {
          background: { type: 'solid', color: '#ffffff' },
          textColor: '#333',
        },
        grid: {
          vertLines: { color: '#f0f0f0' },
          horzLines: { color: '#f0f0f0' },
        },
        timeScale: {
          timeVisible: true,
          secondsVisible: false,
        },
      });

      this.candlestickSeries = this.chart.addCandlestickSeries({
        upColor: '#ef4444',
        downColor: '#22c55e',
        borderUpColor: '#ef4444',
        borderDownColor: '#22c55e',
        wickUpColor: '#ef4444',
        wickDownColor: '#22c55e',
      });

      const resizeObserver = new ResizeObserver(() => {
        this.chart.applyOptions({ 
          width: container.clientWidth,
          height: container.clientHeight
        });
      });
      resizeObserver.observe(container);
    }

    const formattedData = data
      .map(item => this.formatKlineData(item))
      .filter(item => item !== null);

    if (formattedData.length > 0) {
      this.candlestickSeries.setData(formattedData);
    } else {
      console.warn('没有有效的K线数据可以渲染');
    }
  }

  setKlinePeriod(period) {
    this.currentKlinePeriod = period;
    
    document.querySelectorAll('.kline-period-btn').forEach(btn => {
      btn.classList.remove('bg-blue-600', 'text-white');
      btn.classList.add('bg-gray-200', 'text-gray-700');
    });

    const activeBtn = document.querySelector(`[data-period="${period}"]`);
    if (activeBtn) {
      activeBtn.classList.remove('bg-gray-200', 'text-gray-700');
      activeBtn.classList.add('bg-blue-600', 'text-white');
    }

    if (this.selectedStock && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'getKline', code: this.selectedStock.code }));
    }
  }

  updateDropdowns() {
    const favoriteSelect = document.getElementById('favoriteStockSelect');
    const alertSelect = document.getElementById('alertStockSelect');
    
    const availableForFavorite = this.stocks.filter(s => !this.isFavorite(s.code));
    const availableForAlert = this.favorites.length > 0 ? this.favorites : this.stocks;

    favoriteSelect.innerHTML = availableForFavorite.map(s => 
      `<option value="${s.code}">${s.code} - ${s.name}</option>`
    ).join('');

    alertSelect.innerHTML = availableForAlert.map(s => 
      `<option value="${s.code}">${s.code} - ${s.name}</option>`
    ).join('');
  }

  isFavorite(code) {
    return this.favorites.some(f => f.code === code);
  }

  addFavorite(stock) {
    if (this.isFavorite(stock.code)) return;
    
    this.favorites.push({
      code: stock.code,
      name: stock.name,
      addedAt: Date.now()
    });
    
    this.saveToStorage('favorites', this.favorites);
    this.subscribe(stock.code);
    this.updateDropdowns();
    
    if (this.selectedStock && this.selectedStock.code === stock.code) {
      document.getElementById('addFavoriteBtn').classList.add('hidden');
    }
    
    console.log(`已添加自选股: ${stock.code}`);
  }

  removeFavorite(code) {
    const index = this.favorites.findIndex(f => f.code === code);
    if (index !== -1) {
      this.favorites.splice(index, 1);
      this.saveToStorage('favorites', this.favorites);
      this.unsubscribe(code);
      this.updateDropdowns();
      this.renderFavorites();
      console.log(`已移除自选股: ${code}`);
    }
  }

  renderFavorites() {
    const container = document.getElementById('favoritesList');
    const emptyDiv = document.getElementById('emptyFavorites');

    if (this.favorites.length === 0) {
      container.innerHTML = '';
      emptyDiv.classList.remove('hidden');
      return;
    }

    emptyDiv.classList.add('hidden');
    container.innerHTML = '';

    this.favorites.forEach(fav => {
      const stock = this.stocks.find(s => s.code === fav.code);
      if (!stock) return;

      const changeClass = stock.changePercent >= 0 ? 'stock-up' : 'stock-down';
      const changeSign = stock.changePercent >= 0 ? '+' : '';

      const card = document.createElement('div');
      card.className = 'bg-gray-50 rounded-lg p-4 hover:shadow-md transition-shadow';
      card.innerHTML = `
        <div class="flex items-center justify-between mb-2">
          <div>
            <div class="font-bold text-gray-800">${stock.code}</div>
            <div class="text-sm text-gray-500">${stock.name}</div>
          </div>
          <button class="remove-favorite-btn text-gray-400 hover:text-red-500" data-code="${stock.code}">
            <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12"></path>
            </svg>
          </button>
        </div>
        <div class="flex items-center justify-between">
          <span class="text-xl font-bold ${changeClass}">¥${stock.price.toFixed(2)}</span>
          <span class="text-sm ${changeClass}">
            ${changeSign}${stock.change.toFixed(2)} (${changeSign}${stock.changePercent.toFixed(2)}%)
          </span>
        </div>
      `;

      container.appendChild(card);
    });

    container.querySelectorAll('.remove-favorite-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const code = e.currentTarget.dataset.code;
        this.removeFavorite(code);
      });
    });
  }

  openAddFavoriteModal() {
    this.updateDropdowns();
    document.getElementById('addFavoriteModal').classList.remove('hidden');
  }

  closeAddFavoriteModal() {
    document.getElementById('addFavoriteModal').classList.add('hidden');
  }

  addAlert() {
    const code = document.getElementById('alertStockSelect').value;
    const type = document.getElementById('alertType').value;
    const price = parseFloat(document.getElementById('alertPrice').value);

    if (!price || price <= 0) {
      alert('请输入有效的目标价格');
      return;
    }

    const stock = this.stocks.find(s => s.code === code);
    if (!stock) return;

    this.alerts.push({
      id: Date.now(),
      code: stock.code,
      name: stock.name,
      type: type,
      targetPrice: price,
      createdAt: Date.now(),
      triggered: false
    });

    this.saveToStorage('alerts', this.alerts);
    this.closeAddAlertModal();
    this.renderAlerts();
    console.log(`已添加价格提醒: ${stock.code} ${type === 'above' ? '上涨到' : '下跌到'} ${price}`);
  }

  removeAlert(id) {
    const index = this.alerts.findIndex(a => a.id === id);
    if (index !== -1) {
      this.alerts.splice(index, 1);
      this.saveToStorage('alerts', this.alerts);
      this.renderAlerts();
    }
  }

  checkAlerts(stock) {
    this.alerts.forEach(alert => {
      if (alert.triggered) return;
      if (alert.code !== stock.code) return;

      const alertKey = `${alert.id}_${Date.now()}`;
      if (this.triggeredAlerts.has(alert.id)) return;

      let shouldTrigger = false;
      if (alert.type === 'above' && stock.price >= alert.targetPrice) {
        shouldTrigger = true;
      } else if (alert.type === 'below' && stock.price <= alert.targetPrice) {
        shouldTrigger = true;
      }

      if (shouldTrigger) {
        this.triggeredAlerts.add(alert.id);
        alert.triggered = true;
        this.saveToStorage('alerts', this.alerts);
        
        const message = alert.type === 'above' 
          ? `${stock.name} (${stock.code}) 价格已上涨到 ¥${stock.price.toFixed(2)}，超过您设置的 ¥${alert.targetPrice.toFixed(2)}`
          : `${stock.name} (${stock.code}) 价格已下跌到 ¥${stock.price.toFixed(2)}，低于您设置的 ¥${alert.targetPrice.toFixed(2)}`;
        
        this.sendNotification('股票价格提醒', message);
        this.renderAlerts();
      }
    });
  }

  renderAlerts() {
    const container = document.getElementById('alertsTable');
    const emptyDiv = document.getElementById('emptyAlerts');

    if (this.alerts.length === 0) {
      container.innerHTML = '';
      emptyDiv.classList.remove('hidden');
      return;
    }

    emptyDiv.classList.add('hidden');
    container.innerHTML = '';

    this.alerts.forEach(alert => {
      const typeText = alert.type === 'above' ? '价格上涨到' : '价格下跌到';
      const statusText = alert.triggered ? '已触发' : '等待中';
      const statusClass = alert.triggered ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800';

      const row = document.createElement('tr');
      row.className = 'border-b hover:bg-gray-50';
      row.innerHTML = `
        <td class="px-4 py-3 text-sm font-medium text-gray-800">${alert.code}</td>
        <td class="px-4 py-3 text-sm text-gray-600">${alert.name}</td>
        <td class="px-4 py-3 text-sm text-gray-600">${typeText}</td>
        <td class="px-4 py-3 text-sm font-medium text-right text-gray-800">¥${alert.targetPrice.toFixed(2)}</td>
        <td class="px-4 py-3">
          <span class="px-2 py-1 text-xs rounded-full ${statusClass}">${statusText}</span>
        </td>
        <td class="px-4 py-3 text-center">
          <button class="remove-alert-btn text-red-500 hover:text-red-700" data-id="${alert.id}">删除</button>
        </td>
      `;

      container.appendChild(row);
    });

    container.querySelectorAll('.remove-alert-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = parseInt(e.currentTarget.dataset.id);
        this.removeAlert(id);
      });
    });
  }

  openAddAlertModal() {
    this.updateDropdowns();
    document.getElementById('addAlertModal').classList.remove('hidden');
  }

  closeAddAlertModal() {
    document.getElementById('addAlertModal').classList.add('hidden');
    document.getElementById('alertPrice').value = '';
  }

  openTradeModal(type, stock) {
    const modal = document.getElementById('tradeModal');
    const title = document.getElementById('tradeModalTitle');
    const confirmBtn = document.getElementById('tradeConfirmBtn');
    
    title.textContent = type === 'buy' ? '买入股票' : '卖出股票';
    confirmBtn.textContent = type === 'buy' ? '确认买入' : '确认卖出';
    confirmBtn.className = type === 'buy' 
      ? 'px-4 py-2 text-white bg-red-600 rounded-lg hover:bg-red-700'
      : 'px-4 py-2 text-white bg-green-600 rounded-lg hover:bg-green-700';
    
    modal.dataset.tradeType = type;
    modal.dataset.stockCode = stock.code;
    
    document.getElementById('tradeStockCode').textContent = stock.code;
    document.getElementById('tradeStockName').textContent = stock.name;
    
    const changeClass = stock.changePercent >= 0 ? 'stock-up' : 'stock-down';
    document.getElementById('tradeCurrentPrice').textContent = `¥${stock.price.toFixed(2)}`;
    document.getElementById('tradeCurrentPrice').className = `font-bold ${changeClass}`;
    
    document.getElementById('tradeAvailableFunds').textContent = `¥${this.portfolio.balance.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
    document.getElementById('tradeQuantity').value = 100;
    document.getElementById('tradeError').classList.add('hidden');
    
    this.updateTradeEstimate();
    modal.classList.remove('hidden');
  }

  closeTradeModal() {
    document.getElementById('tradeModal').classList.add('hidden');
  }

  updateTradeEstimate() {
    const modal = document.getElementById('tradeModal');
    const type = modal.dataset.tradeType;
    const code = modal.dataset.stockCode;
    const quantity = parseInt(document.getElementById('tradeQuantity').value) || 0;
    
    const stock = this.stocks.find(s => s.code === code);
    if (!stock) return;
    
    const amount = stock.price * quantity;
    document.getElementById('tradeEstimatedAmount').textContent = `¥${amount.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
  }

  executeTrade() {
    const modal = document.getElementById('tradeModal');
    const type = modal.dataset.tradeType;
    const code = modal.dataset.stockCode;
    const quantity = parseInt(document.getElementById('tradeQuantity').value) || 0;
    
    const stock = this.stocks.find(s => s.code === code);
    if (!stock) {
      this.showTradeError('未找到股票信息');
      return;
    }
    
    if (quantity <= 0) {
      this.showTradeError('请输入有效的交易数量');
      return;
    }
    
    const amount = stock.price * quantity;
    
    if (type === 'buy') {
      if (amount > this.portfolio.balance) {
        this.showTradeError('可用资金不足');
        return;
      }
      
      this.portfolio.balance -= amount;
      
      const holding = this.portfolio.holdings.find(h => h.code === code);
      if (holding) {
        const totalCost = holding.avgCost * holding.quantity + amount;
        const totalQuantity = holding.quantity + quantity;
        holding.avgCost = totalCost / totalQuantity;
        holding.quantity = totalQuantity;
      } else {
        this.portfolio.holdings.push({
          code: stock.code,
          name: stock.name,
          quantity: quantity,
          avgCost: stock.price
        });
      }
    } else {
      const holding = this.portfolio.holdings.find(h => h.code === code);
      if (!holding || holding.quantity < quantity) {
        this.showTradeError('持仓数量不足');
        return;
      }
      
      this.portfolio.balance += amount;
      holding.quantity -= quantity;
      
      if (holding.quantity === 0) {
        const index = this.portfolio.holdings.indexOf(holding);
        this.portfolio.holdings.splice(index, 1);
      }
    }
    
    this.tradeHistory.unshift({
      id: Date.now(),
      time: Date.now(),
      code: stock.code,
      name: stock.name,
      type: type,
      price: stock.price,
      quantity: quantity,
      amount: amount
    });
    
    this.saveToStorage('portfolio', this.portfolio);
    this.saveToStorage('tradeHistory', this.tradeHistory);
    
    this.updateUI();
    this.closeTradeModal();
    this.subscribe(code);
    
    console.log(`交易成功: ${type === 'buy' ? '买入' : '卖出'} ${stock.code} ${quantity}股，价格 ¥${stock.price.toFixed(2)}`);
  }

  showTradeError(message) {
    const errorDiv = document.getElementById('tradeError');
    errorDiv.textContent = message;
    errorDiv.classList.remove('hidden');
  }

  renderPortfolio() {
    const container = document.getElementById('portfolioTable');
    const emptyDiv = document.getElementById('emptyPortfolio');

    this.updatePortfolioValues();

    if (this.portfolio.holdings.length === 0) {
      container.innerHTML = '';
      emptyDiv.classList.remove('hidden');
      return;
    }

    emptyDiv.classList.add('hidden');
    container.innerHTML = '';

    this.portfolio.holdings.forEach(holding => {
      const stock = this.stocks.find(s => s.code === holding.code);
      if (!stock) return;

      const currentValue = stock.price * holding.quantity;
      const costValue = holding.avgCost * holding.quantity;
      const profit = currentValue - costValue;
      const profitPercent = (profit / costValue) * 100;
      
      const profitClass = profit >= 0 ? 'stock-up' : 'stock-down';
      const profitSign = profit >= 0 ? '+' : '';

      const row = document.createElement('tr');
      row.className = 'border-b hover:bg-gray-50';
      row.innerHTML = `
        <td class="px-4 py-3 text-sm font-medium text-gray-800">${holding.code}</td>
        <td class="px-4 py-3 text-sm text-gray-600">${holding.name}</td>
        <td class="px-4 py-3 text-sm text-right text-gray-800">${holding.quantity}</td>
        <td class="px-4 py-3 text-sm text-right text-gray-800">¥${holding.avgCost.toFixed(2)}</td>
        <td class="px-4 py-3 text-sm text-right font-medium ${profitClass}">¥${stock.price.toFixed(2)}</td>
        <td class="px-4 py-3 text-sm text-right text-gray-800">¥${currentValue.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</td>
        <td class="px-4 py-3 text-sm text-right font-medium ${profitClass}">
          ${profitSign}¥${profit.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}<br>
          <span class="text-xs">${profitSign}${profitPercent.toFixed(2)}%</span>
        </td>
        <td class="px-4 py-3 text-center">
          <button class="sell-holding-btn px-3 py-1 text-sm bg-green-50 text-green-600 rounded hover:bg-green-100" data-code="${holding.code}">
            卖出
          </button>
        </td>
      `;

      container.appendChild(row);
    });

    container.querySelectorAll('.sell-holding-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const code = e.currentTarget.dataset.code;
        const holding = this.portfolio.holdings.find(h => h.code === code);
        const stock = this.stocks.find(s => s.code === code);
        if (holding && stock) {
          this.openTradeModal('sell', stock);
        }
      });
    });
  }

  updatePortfolioValues() {
    let holdingValue = 0;
    let totalProfit = 0;

    this.portfolio.holdings.forEach(holding => {
      const stock = this.stocks.find(s => s.code === holding.code);
      if (stock) {
        const currentValue = stock.price * holding.quantity;
        const costValue = holding.avgCost * holding.quantity;
        holdingValue += currentValue;
        totalProfit += (currentValue - costValue);
      }
    });

    const totalAssets = this.portfolio.balance + holdingValue;

    document.getElementById('virtualBalance').textContent = `¥${this.portfolio.balance.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
    document.getElementById('totalAssets').textContent = `¥${totalAssets.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
    document.getElementById('availableFunds').textContent = `¥${this.portfolio.balance.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
    document.getElementById('holdingValue').textContent = `¥${holdingValue.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
    
    const profitClass = totalProfit >= 0 ? 'text-orange-700' : 'text-green-700';
    const profitSign = totalProfit >= 0 ? '+' : '';
    document.getElementById('totalProfit').className = `text-2xl font-bold ${profitClass}`;
    document.getElementById('totalProfit').textContent = `${profitSign}¥${totalProfit.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}`;
  }

  renderTradeHistory() {
    const container = document.getElementById('historyTable');
    const emptyDiv = document.getElementById('emptyHistory');

    if (this.tradeHistory.length === 0) {
      container.innerHTML = '';
      emptyDiv.classList.remove('hidden');
      return;
    }

    emptyDiv.classList.add('hidden');
    container.innerHTML = '';

    this.tradeHistory.slice(0, 50).forEach(trade => {
      const typeClass = trade.type === 'buy' ? 'bg-red-100 text-red-800' : 'bg-green-100 text-green-800';
      const typeText = trade.type === 'buy' ? '买入' : '卖出';
      const time = new Date(trade.time).toLocaleString('zh-CN');

      const row = document.createElement('tr');
      row.className = 'border-b hover:bg-gray-50';
      row.innerHTML = `
        <td class="px-4 py-3 text-sm text-gray-600">${time}</td>
        <td class="px-4 py-3 text-sm font-medium text-gray-800">${trade.code}</td>
        <td class="px-4 py-3 text-sm text-gray-600">${trade.name}</td>
        <td class="px-4 py-3">
          <span class="px-2 py-1 text-xs rounded-full ${typeClass}">${typeText}</span>
        </td>
        <td class="px-4 py-3 text-sm text-right text-gray-800">¥${trade.price.toFixed(2)}</td>
        <td class="px-4 py-3 text-sm text-right text-gray-800">${trade.quantity}</td>
        <td class="px-4 py-3 text-sm text-right font-medium text-gray-800">¥${trade.amount.toLocaleString('zh-CN', { minimumFractionDigits: 2 })}</td>
      `;

      container.appendChild(row);
    });
  }

  updateUI() {
    this.renderStockList();
    this.updatePortfolioValues();
  }

  requestNotificationPermission() {
    if ('Notification' in window) {
      if (Notification.permission === 'default') {
        Notification.requestPermission();
      }
    }
  }

  sendNotification(title, message) {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, {
        body: message,
        icon: '/favicon.ico'
      });
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  window.stockApp = new StockApp();
});
