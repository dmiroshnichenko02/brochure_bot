import TelegramBot from 'node-telegram-bot-api';
import dotenv from 'dotenv';
import * as sheets from './sheets.js';

dotenv.config();

const BOT_TOKEN = process.env.BOT_TOKEN || '';

if (!BOT_TOKEN) {
  console.error('Error: BOT_TOKEN is not set in .env file!');
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10
    }
  }
});

let stockCache = {};
let countriesCache = [];
const brochureIdMap = {};
let brochureCounter = 0;
const userActionMessages = {};
const userMessageHistory = {};
const userStockMessages = {};
const allBotMessages = {};
const adminWaitingForAmount = {};
let allowedUsers = [];
let adminUsers = [];

async function refreshStock() {
  try {
    stockCache = await sheets.getStock();
    countriesCache = await sheets.getCountries();
    
    const accessData = await sheets.getAccessList();
    allowedUsers = accessData.users || [];
    adminUsers = accessData.admins || [];
    
    brochureCounter = 0;
    Object.keys(stockCache).forEach(code => {
      const id = `b${brochureCounter++}`;
      brochureIdMap[id] = code;
    });
    
    return true;
  } catch (error) {
    console.error('Error refreshing stock:', error.message);
    return false;
  }
}

function getBrochureId(code) {
  for (const [id, brochureCode] of Object.entries(brochureIdMap)) {
    if (brochureCode === code) return id;
  }
  return null;
}

function getBrochureCode(id) {
  return brochureIdMap[id] || null;
}

function isAdmin(userId, username, firstName) {
  const userName = username || '';
  const userFirstName = firstName || '';
  const fullName = `${userFirstName} ${userName}`.trim();
  
  return adminUsers.some(adminName => 
    adminName.toLowerCase() === userName.toLowerCase() ||
    adminName.toLowerCase() === userFirstName.toLowerCase() ||
    adminName.toLowerCase() === fullName.toLowerCase() ||
    adminName === userName ||
    adminName === userFirstName ||
    adminName === fullName
  );
}

function isAllowed(userId, username, firstName) {
  if (isAdmin(userId, username, firstName)) {
    return true;
  }
  
  if (allowedUsers.length === 0) {
    return false;
  }
  
  const userName = username || '';
  const userFirstName = firstName || '';
  const fullName = `${userFirstName} ${userName}`.trim();
  
  return allowedUsers.some(allowedName => 
    allowedName.toLowerCase() === userName.toLowerCase() ||
    allowedName.toLowerCase() === userFirstName.toLowerCase() ||
    allowedName.toLowerCase() === fullName.toLowerCase() ||
    allowedName === userName ||
    allowedName === userFirstName ||
    allowedName === fullName
  );
}

async function createMainMenu(userId, username = '', firstName = '') {
  await refreshStock();
  
  const countryButtons = countriesCache.map(country => ({
    text: country,
    callback_data: `country_${country}`
  }));
  
  const countryRows = [];
  for (let i = 0; i < countryButtons.length; i += 2) {
    const row = countryButtons.slice(i, i + 2);
    countryRows.push(row);
  }
  
  const keyboard = [
    ...countryRows,
    [{ text: 'Show All Stock', callback_data: 'show_all_stock' }]
  ];
  
  if (userId && isAdmin(userId, username, firstName)) {
    keyboard.push([{ text: 'Admin: Add Stock', callback_data: 'admin_add_stock' }]);
  }
  
  return {
    reply_markup: {
      inline_keyboard: keyboard
    }
  };
}

async function createBrochureMenu(country) {
  const brochures = await sheets.getBrochuresByCountry(country);
  
  const keyboard = brochures.map(code => {
    const id = getBrochureId(code);
    const displayText = code.length > 50 ? `${code.substring(0, 47)}...` : code;
    const stock = stockCache[code];
    const stockText = stock ? `${stock.current}` : '0';
    return [{
      text: `${displayText} (${stockText})`,
      callback_data: `brochure_${id}`
    }];
  });
  
  keyboard.push([{ text: 'Back to Menu', callback_data: 'back_to_menu' }]);
  
  return {
    reply_markup: {
      inline_keyboard: keyboard
    }
  };
}

function createBrochureActionMenu(brochureId) {
  return {
    reply_markup: {
      inline_keyboard: [
        [{ text: 'Add +', callback_data: `add_${brochureId}` }, { text: 'Left -', callback_data: `left_${brochureId}` }],
        [{ text: 'Take', callback_data: `take_${brochureId}` }, { text: 'Return', callback_data: `return_${brochureId}` }],
        [{ text: 'Back', callback_data: `back_country_${stockCache[getBrochureCode(brochureId)]?.country || ''}` }]
      ]
    }
  };
}

async function createAdminCountryMenu() {
  await refreshStock();
  return {
    reply_markup: {
      inline_keyboard: [
        ...countriesCache.map(country => [{
          text: country,
          callback_data: `admin_select_${country}`
        }]),
        [{ text: 'Back', callback_data: 'back_to_menu' }]
      ]
    }
  };
}

async function createAdminBrochureMenu(country) {
  const brochures = await sheets.getBrochuresByCountry(country);
  return {
    reply_markup: {
      inline_keyboard: [
        ...brochures.map(code => [{
          text: code,
          callback_data: `admin_brochure_${code}`
        }]),
        [{ text: 'Back', callback_data: 'admin_add_stock' }]
      ]
    }
  };
}

function createAdminAmountMenu(brochureId) {
  const amounts = [1, 5, 10, 20, 50];
  const brochureCode = getBrochureCode(brochureId);
  return {
    reply_markup: {
      inline_keyboard: [
        ...amounts.map(amount => [{
          text: `+${amount}`,
          callback_data: `admin_add_${brochureId}_${amount}`
        }]),
        [{ text: 'Custom amount', callback_data: `admin_custom_${brochureId}` }],
        [{ text: 'Back', callback_data: `admin_select_${stockCache[brochureCode]?.country || ''}` }]
      ]
    }
  };
}

const userCounters = {};

bot.onText(/\/start/, async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const username = msg.from.username || '';
  const firstName = msg.from.first_name || '';
  
  const accessData = await sheets.getAccessList();
  allowedUsers = accessData.users || [];
  adminUsers = accessData.admins || [];
  
  if (!isAllowed(userId, username, firstName)) {
    bot.sendMessage(chatId, 'Access denied. This bot is private.');
    return;
  }
  
  await refreshStock();
  userCounters[userId] = {};
  userMessageHistory[userId] = [];
  delete adminWaitingForAmount[userId];
  
  const menu = await createMainMenu(userId, username, firstName);
  const message = await bot.sendMessage(chatId, 'Welcome! Select a language:', menu);
  await addToHistory(userId, message.message_id, chatId);
});

bot.onText(/\/myid/, (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const username = msg.from.username || 'No username';
  const firstName = msg.from.first_name || 'Unknown';
  
  const message = `Your Telegram ID: \`${userId}\`\n\n` +
    `Username: @${username}\n` +
    `First Name: ${firstName}\n\n` +
    `Add your username or first name to the Access sheet in Google Sheets:\n` +
    `- Column A (User Name) for regular access\n` +
    `- Column B (Admin Name) for admin access`;
  
  bot.sendMessage(chatId, message, { parse_mode: 'Markdown' });
});

bot.on('message', async (msg) => {
  const chatId = msg.chat.id;
  const userId = msg.from.id;
  const username = msg.from.username || '';
  const firstName = msg.from.first_name || '';
  const text = msg.text;
  
  const accessData = await sheets.getAccessList();
  allowedUsers = accessData.users || [];
  adminUsers = accessData.admins || [];
  
  if (!isAllowed(userId, username, firstName)) {
    await bot.sendMessage(chatId, 'Access denied. This bot is private.');
    return;
  }
  
  if (!text || msg.text.startsWith('/')) {
    return;
  }
  
  if (adminWaitingForAmount[userId]) {
    if (!isAdmin(userId, username, firstName)) {
      delete adminWaitingForAmount[userId];
      return;
    }
    
    const amount = parseInt(text.trim());
    
    if (isNaN(amount) || amount <= 0) {
      await bot.sendMessage(chatId, 'Please enter a valid positive number.');
      return;
    }
    
    const { brochureId, brochureCode } = adminWaitingForAmount[userId];
    delete adminWaitingForAmount[userId];
    
    const item = stockCache[brochureCode];
    if (!item) {
      await bot.sendMessage(chatId, 'Item not found.');
      return;
    }
    
    try {
      const newStock = item.current + amount;
      await sheets.updateStock(brochureCode, newStock);
      await sheets.addLog(userId, msg.from.username || '', msg.from.first_name || '', brochureCode, 'Admin Added', amount);
      await refreshStock();
      
      const menu = await createMainMenu(userId, msg.from.username || '', msg.from.first_name || '');
      const message = await bot.sendMessage(chatId, `Added ${amount} to ${brochureCode}. Select a language or category:`, menu);
      await addToHistory(userId, message.message_id, chatId);
    } catch (error) {
      console.error('Error adding stock:', error);
      await bot.sendMessage(chatId, 'Error adding stock. Please try again.');
    }
  }
});

async function deleteUserActionMessage(chatId, userId) {
  if (userActionMessages[userId]) {
    try {
      await bot.deleteMessage(chatId, userActionMessages[userId]);
    } catch (e) {
    }
    delete userActionMessages[userId];
  }
}

async function deleteAllUserActionMessages(chatId, userId) {
  if (userActionMessages[userId]) {
    try {
      await bot.deleteMessage(chatId, userActionMessages[userId]);
    } catch (e) {
    }
    delete userActionMessages[userId];
  }
}

async function addToHistory(userId, messageId, chatId) {
  if (!userMessageHistory[userId]) {
    userMessageHistory[userId] = [];
  }
  const timestamp = Date.now();
  userMessageHistory[userId].push({ messageId, chatId, timestamp });
  
  if (!allBotMessages[chatId]) {
    allBotMessages[chatId] = [];
  }
  allBotMessages[chatId].push({ messageId, chatId, userId, timestamp });
  
  await cleanupOldMessages(userId, chatId);
}

async function cleanupOldMessages(userId, chatId) {
  if (!userMessageHistory[userId] || userMessageHistory[userId].length <= 1) {
    return;
  }
  
  const history = userMessageHistory[userId];
  const messagesToDelete = history.slice(0, -1);
  userMessageHistory[userId] = [history[history.length - 1]];
  
  setTimeout(async () => {
    for (const msg of messagesToDelete) {
      try {
        await bot.deleteMessage(msg.chatId, msg.messageId);
        
        if (allBotMessages[chatId]) {
          allBotMessages[chatId] = allBotMessages[chatId].filter(
            m => m.messageId !== msg.messageId
          );
        }
      } catch (e) {
        if (e.response && e.response.body && e.response.body.error_code === 400) {
          if (allBotMessages[chatId]) {
            allBotMessages[chatId] = allBotMessages[chatId].filter(
              m => m.messageId !== msg.messageId
            );
          }
        }
      }
    }
  }, 100);
}

async function scheduleStockMessageDeletion(userId, messageId, chatId) {
  userStockMessages[userId] = { messageId, chatId };
  
  setTimeout(async () => {
    try {
      await bot.deleteMessage(chatId, messageId);
      if (userStockMessages[userId] && userStockMessages[userId].messageId === messageId) {
        delete userStockMessages[userId];
      }
    } catch (e) {
    }
  }, 60000);
}

async function cleanupOldMessagesByTime() {
  try {
    const twoMinutesAgo = Date.now() - 120000;
    let totalDeleted = 0;
    
    for (const chatId in allBotMessages) {
      const messages = allBotMessages[chatId];
      if (!messages || messages.length === 0) {
        delete allBotMessages[chatId];
        continue;
      }
      
      const messagesToDelete = [];
      const messagesToKeep = [];
      
      for (const msg of messages) {
        if (msg.timestamp && msg.timestamp < twoMinutesAgo) {
          messagesToDelete.push(msg);
        } else {
          messagesToKeep.push(msg);
        }
      }
      
      if (messagesToDelete.length > 0) {
        for (const msg of messagesToDelete) {
          try {
            await bot.deleteMessage(msg.chatId, msg.messageId);
            totalDeleted++;
          } catch (e) {
            if (e.response && e.response.body) {
              const errorCode = e.response.body.error_code;
              if (errorCode === 400 || errorCode === 404) {
                totalDeleted++;
              }
            }
          }
          
          if (userMessageHistory[msg.userId]) {
            userMessageHistory[msg.userId] = userMessageHistory[msg.userId].filter(
              m => m.messageId !== msg.messageId
            );
          }
        }
        
        if (messagesToKeep.length > 0) {
          allBotMessages[chatId] = messagesToKeep;
        } else {
          delete allBotMessages[chatId];
        }
      }
    }
    
    if (totalDeleted > 0) {
      console.log(`Cleaned up ${totalDeleted} old messages`);
    }
  } catch (error) {
    console.error('Error in cleanupOldMessagesByTime:', error);
  }
}

setInterval(async () => {
  await cleanupOldMessagesByTime();
}, 15000);

setTimeout(async () => {
  await cleanupOldMessagesByTime();
}, 5000);

bot.on('callback_query', async (query) => {
  const chatId = query.message.chat.id;
  const userId = query.from.id;
  const username = query.from.username || '';
  const firstName = query.from.first_name || '';
  const data = query.data;

  const accessData = await sheets.getAccessList();
  allowedUsers = accessData.users || [];
  adminUsers = accessData.admins || [];

  if (!isAllowed(userId, username, firstName)) {
    await bot.answerCallbackQuery(query.id, { text: 'Access denied', show_alert: true });
    return;
  }

  if (!userCounters[userId]) {
    userCounters[userId] = {};
  }

  if (data === 'back_to_menu') {
    await deleteAllUserActionMessages(chatId, userId);
    const menu = await createMainMenu(userId, username, firstName);
    await bot.answerCallbackQuery(query.id);
    const message = await bot.sendMessage(chatId, 'Select a language or category:', menu);
    await addToHistory(userId, message.message_id, chatId);
    return;
  }

  if (data === 'show_all_stock') {
    await refreshStock();
    let stockText = 'Current Stock:\n\n';
    
    for (const country of countriesCache) {
      stockText += `\n*${country}:*\n`;
      const brochures = await sheets.getBrochuresByCountry(country);
      for (const code of brochures) {
        const item = stockCache[code];
        if (item) {
          stockText += `${code}: ${item.current} \n`;
        }
      }
    }
    
    await bot.answerCallbackQuery(query.id);
    const stockMessage = await bot.sendMessage(chatId, stockText, { parse_mode: 'Markdown' });
    await scheduleStockMessageDeletion(userId, stockMessage.message_id, chatId);
    
    const menu = await createMainMenu(userId, username, firstName);
    const menuMessage = await bot.sendMessage(chatId, 'Select a language or category:', menu);
    await addToHistory(userId, menuMessage.message_id, chatId);
    return;
  }

  if (data.startsWith('country_')) {
    const country = data.replace('country_', '');
    await deleteUserActionMessage(chatId, userId);
    const menu = await createBrochureMenu(country);
    await bot.answerCallbackQuery(query.id);
    const message = await bot.sendMessage(chatId, `Select item for ${country}:`, menu);
    await addToHistory(userId, message.message_id, chatId);
    return;
  }

  if (data.startsWith('back_country_')) {
    const country = data.replace('back_country_', '');
    await deleteUserActionMessage(chatId, userId);
    const menu = await createBrochureMenu(country);
    await bot.answerCallbackQuery(query.id);
    const message = await bot.sendMessage(chatId, `Select item for ${country}:`, menu);
    await addToHistory(userId, message.message_id, chatId);
    return;
  }

  if (data.startsWith('brochure_')) {
    const brochureId = data.replace('brochure_', '');
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode || !stockCache[brochureCode]) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }

    const item = stockCache[brochureCode];
    
    if (!userCounters[userId][brochureCode]) {
      userCounters[userId][brochureCode] = 0;
    }

    const counter = userCounters[userId][brochureCode];
    const menu = createBrochureActionMenu(brochureId);
    
    await deleteAllUserActionMessages(chatId, userId);
    
    const message = await bot.sendMessage(
      chatId,
      `Item: ${brochureCode}\n` +
      `Language: ${item.country}\n` +
      `Current Stock: ${item.current}\n` +
      `Counter: ${counter}`,
      menu
    );
    
    userActionMessages[userId] = message.message_id;
    await addToHistory(userId, message.message_id, chatId);
    await bot.answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith('add_')) {
    const brochureId = data.replace('add_', '');
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }
    
    if (!userCounters[userId][brochureCode]) {
      userCounters[userId][brochureCode] = 0;
    }
    
    userCounters[userId][brochureCode] += 1;
    const counter = userCounters[userId][brochureCode];
    const item = stockCache[brochureCode];
    const menu = createBrochureActionMenu(brochureId);
    const messageId = userActionMessages[userId];
    
    if (messageId) {
      await bot.editMessageText(
        `Item: ${brochureCode}\n` +
        `Language: ${item.country}\n` +
        `Current Stock: ${item.current}\n` +
        `Counter: ${counter}`,
        {
          chat_id: chatId,
          message_id: messageId,
          ...menu
        }
      );
    }
    
    await bot.answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith('left_')) {
    const brochureId = data.replace('left_', '');
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }
    
    if (!userCounters[userId][brochureCode]) {
      userCounters[userId][brochureCode] = 0;
    }
    
    if (userCounters[userId][brochureCode] > 0) {
      userCounters[userId][brochureCode] -= 1;
    }
    const counter = userCounters[userId][brochureCode];
    const item = stockCache[brochureCode];
    const menu = createBrochureActionMenu(brochureId);
    const messageId = userActionMessages[userId];
    
    if (messageId) {
      await bot.editMessageText(
        `Item: ${brochureCode}\n` +
        `Language: ${item.country}\n` +
        `Current Stock: ${item.current}\n` +
        `Counter: ${counter}`,
        {
          chat_id: chatId,
          message_id: messageId,
          ...menu
        }
      );
    }
    
    await bot.answerCallbackQuery(query.id);
    return;
  }

  if (data.startsWith('take_')) {
    const brochureId = data.replace('take_', '');
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }

    const counter = userCounters[userId][brochureCode] || 0;
    
    if (counter <= 0) {
      await bot.answerCallbackQuery(query.id, { 
        text: 'Counter must be greater than 0 to take brochures', 
        show_alert: true 
      });
      return;
    }

    const item = stockCache[brochureCode];
    if (!item) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }

    const newStock = item.current - counter;
    
    if (newStock < 0) {
      await bot.answerCallbackQuery(query.id, { 
        text: 'Cannot take more than available stock', 
        show_alert: true 
      });
      return;
    }

    try {
      await sheets.updateStock(brochureCode, newStock);
      await sheets.addLog(userId, username, firstName, brochureCode, 'Taken', counter);
      
      await deleteAllUserActionMessages(chatId, userId);
      
      userCounters[userId][brochureCode] = 0;
      await refreshStock();

      await bot.answerCallbackQuery(query.id);
      const confirmMessage = await bot.sendMessage(chatId, `For ${brochureCode}: ${counter} items taken`);
      await addToHistory(userId, confirmMessage.message_id, chatId);
      
      const menu = await createMainMenu(userId, username, firstName);
      const menuMessage = await bot.sendMessage(chatId, 'Select a language or category:', menu);
      await addToHistory(userId, menuMessage.message_id, chatId);
    } catch (error) {
      console.error('Error updating stock:', error);
      await bot.answerCallbackQuery(query.id, { 
        text: 'Error updating stock. Please try again.', 
        show_alert: true 
      });
    }
    return;
  }

  if (data.startsWith('return_')) {
    const brochureId = data.replace('return_', '');
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }

    const counter = userCounters[userId][brochureCode] || 0;
    
    if (counter <= 0) {
      await bot.answerCallbackQuery(query.id, { 
        text: 'Counter must be greater than 0 to return brochures', 
        show_alert: true 
      });
      return;
    }

    const item = stockCache[brochureCode];
    if (!item) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }

    const newStock = item.current + counter;

    try {
      await sheets.updateStock(brochureCode, newStock);
      await sheets.addLog(userId, username, firstName, brochureCode, 'Returned', counter);
      
      await deleteAllUserActionMessages(chatId, userId);
      
      userCounters[userId][brochureCode] = 0;
      await refreshStock();

      await bot.answerCallbackQuery(query.id);
      const confirmMessage = await bot.sendMessage(chatId, `For ${brochureCode}: ${counter} items returned`);
      await addToHistory(userId, confirmMessage.message_id, chatId);
      
      const menu = await createMainMenu(userId, username, firstName);
      const menuMessage = await bot.sendMessage(chatId, 'Select a language or category:', menu);
      await addToHistory(userId, menuMessage.message_id, chatId);
    } catch (error) {
      console.error('Error updating stock:', error);
      await bot.answerCallbackQuery(query.id, { 
        text: 'Error updating stock. Please try again.', 
        show_alert: true 
      });
    }
    return;
  }

  if (data === 'admin_add_stock') {
    if (!isAdmin(userId, username, firstName)) {
      await bot.answerCallbackQuery(query.id, { text: 'Access denied', show_alert: true });
      return;
    }
    try {
      await bot.answerCallbackQuery(query.id);
      const menu = await createAdminCountryMenu();
      const message = await bot.sendMessage(chatId, 'Select language or category to add stock:', menu);
      await addToHistory(userId, message.message_id, chatId);
    } catch (error) {
      console.error('Error in admin_add_stock:', error);
      try {
        await bot.answerCallbackQuery(query.id, { text: 'Error opening admin panel', show_alert: true });
      } catch (e) {
      }
      try {
        await bot.sendMessage(chatId, 'Error opening admin panel. Please try again.');
      } catch (e) {
      }
    }
    return;
  }

  if (data.startsWith('admin_select_')) {
    if (!isAdmin(userId, username, firstName)) {
      await bot.answerCallbackQuery(query.id, { text: 'Access denied', show_alert: true });
      return;
    }
    await bot.answerCallbackQuery(query.id);
    const country = data.replace('admin_select_', '');
    const menu = await createAdminBrochureMenu(country);
    const message = await bot.sendMessage(chatId, `Select item for ${country}:`, menu);
    await addToHistory(userId, message.message_id, chatId);
    return;
  }

  if (data.startsWith('admin_brochure_')) {
    if (!isAdmin(userId, username, firstName)) {
      await bot.answerCallbackQuery(query.id, { text: 'Access denied', show_alert: true });
      return;
    }
    const brochureCode = data.replace('admin_brochure_', '');
    
    if (!brochureCode || !stockCache[brochureCode]) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }
    
    const brochureId = getBrochureId(brochureCode);
    if (!brochureId) {
      await bot.answerCallbackQuery(query.id, { text: 'Item ID not found', show_alert: true });
      return;
    }
    
    await bot.answerCallbackQuery(query.id);
    const menu = createAdminAmountMenu(brochureId);
    const message = await bot.sendMessage(chatId, `Add stock for ${brochureCode}:`, menu);
    await addToHistory(userId, message.message_id, chatId);
    return;
  }

  if (data.startsWith('admin_custom_')) {
    if (!isAdmin(userId, username, firstName)) {
      await bot.answerCallbackQuery(query.id, { text: 'Access denied', show_alert: true });
      return;
    }
    const brochureId = data.replace('admin_custom_', '');
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }
    
    adminWaitingForAmount[userId] = { brochureId, brochureCode };
    await bot.answerCallbackQuery(query.id);
    const message = await bot.sendMessage(chatId, `Enter the amount to add to ${brochureCode}:`, {
      reply_markup: {
        force_reply: true,
        input_field_placeholder: 'Enter number'
      }
    });
    await addToHistory(userId, message.message_id, chatId);
    return;
  }

  if (data.startsWith('admin_add_')) {
    if (!isAdmin(userId, username, firstName)) {
      await bot.answerCallbackQuery(query.id, { text: 'Access denied', show_alert: true });
      return;
    }
    const parts = data.replace('admin_add_', '').split('_');
    const brochureId = parts[0];
    const amount = parseInt(parts[1]);
    const brochureCode = getBrochureCode(brochureId);
    
    if (!brochureCode) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }
    
    const item = stockCache[brochureCode];
    if (!item) {
      await bot.answerCallbackQuery(query.id, { text: 'Item not found', show_alert: true });
      return;
    }

    try {
      const newStock = item.current + amount;
      await sheets.updateStock(brochureCode, newStock);
      await sheets.addLog(userId, username, firstName, brochureCode, 'Admin Added', amount);
      await refreshStock();
      
      await bot.answerCallbackQuery(query.id, { text: `Added ${amount} to ${brochureCode}`, show_alert: true });
      
      const menu = await createMainMenu(userId, username, firstName);
      const message = await bot.sendMessage(chatId, 'Select a language or category:', menu);
      await addToHistory(userId, message.message_id, chatId);
    } catch (error) {
      console.error('Error adding stock:', error);
      await bot.answerCallbackQuery(query.id, { 
        text: 'Error adding stock. Please try again.', 
        show_alert: true 
      });
    }
    return;
  }
});

bot.on('polling_error', (error) => {
  if (error.code === 'EFATAL') {
    console.error('Fatal polling error:', error.message);
    console.error('This might be due to:');
    console.error('1. Invalid BOT_TOKEN');
    console.error('2. Network connection issues');
    console.error('3. Telegram API temporary unavailability');
    console.error('Bot will attempt to reconnect...');
  } else {
    console.error('Polling error:', error.message || error);
  }
});

bot.on('error', (error) => {
  console.error('Bot error:', error.message || error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

refreshStock().then(() => {
  console.log('Bot is starting...');
  if (adminUsers.length > 0) {
    console.log(`Admin users: ${adminUsers.join(', ')}`);
  }
  if (allowedUsers.length > 0) {
    console.log(`Allowed users: ${allowedUsers.join(', ')}`);
  } else {
    console.log('Allowed users: All users (empty list)');
  }
  console.log('Bot is running...');
}).catch(error => {
  console.error('Error initializing bot:', error);
  process.exit(1);
});
