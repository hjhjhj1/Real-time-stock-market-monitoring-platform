const fs = require('fs');
const path = require('path');

class DataStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.ensureDataDir();
  }

  ensureDataDir() {
    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
  }

  getFilePath(collection) {
    return path.join(this.dataDir, `${collection}.json`);
  }

  read(collection) {
    const filePath = this.getFilePath(collection);
    try {
      if (fs.existsSync(filePath)) {
        const data = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(data);
      }
    } catch (error) {
      console.error(`读取 ${collection} 数据失败:`, error);
    }
    return [];
  }

  write(collection, data) {
    const filePath = this.getFilePath(collection);
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
      return true;
    } catch (error) {
      console.error(`写入 ${collection} 数据失败:`, error);
      return false;
    }
  }

  findAll(collection) {
    return this.read(collection);
  }

  findById(collection, id) {
    const data = this.read(collection);
    return data.find(item => item.id === id);
  }

  insert(collection, item) {
    const data = this.read(collection);
    const newItem = {
      ...item,
      id: this.generateId(),
      createdAt: Date.now()
    };
    data.push(newItem);
    this.write(collection, data);
    return newItem;
  }

  update(collection, id, updates) {
    const data = this.read(collection);
    const index = data.findIndex(item => item.id === id);
    if (index !== -1) {
      data[index] = {
        ...data[index],
        ...updates,
        updatedAt: Date.now()
      };
      this.write(collection, data);
      return data[index];
    }
    return null;
  }

  delete(collection, id) {
    const data = this.read(collection);
    const index = data.findIndex(item => item.id === id);
    if (index !== -1) {
      const deleted = data.splice(index, 1)[0];
      this.write(collection, data);
      return deleted;
    }
    return null;
  }

  findOne(collection, predicate) {
    const data = this.read(collection);
    return data.find(predicate);
  }

  find(collection, predicate) {
    const data = this.read(collection);
    return predicate ? data.filter(predicate) : data;
  }

  generateId() {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }
}

const dataDir = path.join(__dirname, '../data');
const dataStore = new DataStore(dataDir);

module.exports = dataStore;
