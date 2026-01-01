import { google } from 'googleapis';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID || '';
const STOCK_SHEET_NAME = process.env.STOCK_SHEET_NAME || 'Stock';
const LOG_SHEET_NAME = process.env.LOG_SHEET_NAME || 'Log';
const GOOGLE_SERVICE_ACCOUNT_PATH = process.env.GOOGLE_SERVICE_ACCOUNT_PATH || '';

if (!SPREADSHEET_ID) {
  console.warn('Warning: GOOGLE_SHEET_ID is not set. Google Sheets integration will not work.');
}

let auth = null;

function loadCredentials() {
  if (GOOGLE_SERVICE_ACCOUNT_PATH) {
    try {
      const filePath = path.resolve(GOOGLE_SERVICE_ACCOUNT_PATH);
      console.log(`Loading credentials from: ${filePath}`);
      if (fs.existsSync(filePath)) {
        const fileContent = fs.readFileSync(filePath, 'utf8');
        const credentials = JSON.parse(fileContent);
        console.log(`✓ Credentials loaded. Service account email: ${credentials.client_email}`);
        return credentials;
      } else {
        throw new Error(`Service account file not found: ${filePath}`);
      }
    } catch (error) {
      console.error(`✗ Error reading service account file: ${error.message}`);
      throw new Error(`Error reading service account file: ${error.message}`);
    }
  }

  const jsonString = process.env.GOOGLE_SERVICE_ACCOUNT || '';
  if (!jsonString) {
    throw new Error('GOOGLE_SERVICE_ACCOUNT or GOOGLE_SERVICE_ACCOUNT_PATH must be set in .env file');
  }

  try {
    const credentials = JSON.parse(jsonString);
    console.log(`✓ Credentials loaded from env. Service account email: ${credentials.client_email}`);
    return credentials;
  } catch (error) {
    console.error('Error parsing GOOGLE_SERVICE_ACCOUNT JSON:');
    console.error('Make sure the JSON is valid and properly escaped in .env file');
    console.error('Or use GOOGLE_SERVICE_ACCOUNT_PATH to point to a JSON file instead');
    throw new Error(`Invalid JSON in GOOGLE_SERVICE_ACCOUNT: ${error.message}`);
  }
}

async function getAuth() {
  if (auth) return auth;

  let credentials;
  try {
    credentials = loadCredentials();
  } catch (error) {
    throw new Error(`Failed to load credentials: ${error.message}`);
  }
  
  if (!credentials.client_email || !credentials.private_key) {
    throw new Error('Google Service Account credentials are incomplete. Missing client_email or private_key');
  }

  auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: credentials.client_email,
      private_key: credentials.private_key.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });

  return auth;
}

async function getSheets() {
  const authClient = await getAuth();
  return google.sheets({ version: 'v4', auth: authClient });
}

async function getSheetNames() {
  try {
    const sheets = await getSheets();
    console.log(`Attempting to access spreadsheet: ${SPREADSHEET_ID}`);
    const response = await sheets.spreadsheets.get({
      spreadsheetId: SPREADSHEET_ID,
    });
    const sheetNames = response.data.sheets.map(sheet => sheet.properties.title);
    console.log(`✓ Successfully accessed spreadsheet. Available sheets: ${sheetNames.join(', ')}`);
    return sheetNames;
  } catch (error) {
    console.error('✗ Error getting sheet names:', error.message);
    if (error.message.includes('not supported')) {
      console.error('');
      console.error('═══════════════════════════════════════════════════════');
      console.error('ERROR: "This operation is not supported for this document"');
      console.error('═══════════════════════════════════════════════════════');
      console.error('');
      console.error('This error usually means the file is Excel (.xlsx) format.');
      console.error('Google Sheets API requires native Google Sheets format.');
      console.error('');
      console.error('SOLUTION - Convert to Google Sheets:');
      console.error('1. In Google Drive, right-click the file');
      console.error('2. Select "Open with" → "Google Sheets"');
      console.error('3. Or: In Google Sheets, go to File → "Save as Google Sheets"');
      console.error('4. Copy the NEW file ID from the URL');
      console.error('5. Update GOOGLE_SHEET_ID in .env with the new ID');
      console.error('');
      console.error('Alternative: Wait a few minutes - sometimes access takes time to propagate');
      console.error('');
      console.error('Current file URL:');
      console.error(`   https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit`);
      console.error('═══════════════════════════════════════════════════════');
    } else if (error.message.includes('permission') || error.message.includes('access')) {
      console.error('');
      console.error('═══════════════════════════════════════════════════════');
      console.error('ACCESS DENIED - Service Account needs permission');
      console.error('═══════════════════════════════════════════════════════');
      const serviceEmail = await getServiceAccountEmail();
      console.error(`Service Account Email: ${serviceEmail}`);
      console.error('');
      console.error('TO FIX THIS:');
      console.error('1. Open your Google Sheet:');
      console.error(`   https://docs.google.com/spreadsheets/d/${SPREADSHEET_ID}/edit`);
      console.error('2. Click "Share" button (top right)');
      console.error(`3. Add this email: ${serviceEmail}`);
      console.error('4. Give it "Editor" access');
      console.error('5. Uncheck "Notify people"');
      console.error('6. Click "Share"');
      console.error('═══════════════════════════════════════════════════════');
    }
    return [];
  }
}

async function getServiceAccountEmail() {
  try {
    const credentials = loadCredentials();
    return credentials.client_email || 'Not found';
  } catch (error) {
    return 'Error loading credentials';
  }
}

export async function getStock() {
  try {
    const sheets = await getSheets();
    
    const availableSheets = await getSheetNames();
    console.log('Available sheets in spreadsheet:', availableSheets);
    
    if (!availableSheets.includes(STOCK_SHEET_NAME)) {
      throw new Error(`Sheet "${STOCK_SHEET_NAME}" not found. Available sheets: ${availableSheets.join(', ')}`);
    }
    
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${STOCK_SHEET_NAME}!A:Z`,
    });

    const rows = response.data.values || [];
    if (rows.length === 0) {
      console.warn(`Sheet "${STOCK_SHEET_NAME}" is empty`);
      return {};
    }

    const headers = rows[0];
    console.log('Found headers:', headers);
    
    const stock = {};

    const brochureIdIdx = findColumnIndex(headers, 'BROCHURE ID');
    const languageIdx = findColumnIndex(headers, 'LANGUAGE');
    const stockIdx = findColumnIndex(headers, 'STOCK');
    const minStockIdx = findColumnIndex(headers, 'MINIMUM STOCK LEFT');

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      if (!row[brochureIdIdx] && !row[0]) continue;

      const brochureName = (row[brochureIdIdx] || row[0] || '').toString().trim();
      const language = languageIdx >= 0 ? (row[languageIdx] || '').toString().trim() : '';
      const currentStock = stockIdx >= 0 ? parseInt(row[stockIdx] || 0) : 0;
      const minStock = minStockIdx >= 0 ? parseInt(row[minStockIdx] || 0) : 0;

      if (!brochureName || brochureName === '' || brochureName.startsWith('![')) continue;

      const brochureCode = `${brochureName} (${language})`;
      const country = language || 'Unknown';

      stock[brochureCode] = {
        code: brochureCode,
        name: brochureName,
        language: language,
        current: currentStock,
        minimum: minStock,
        country: country,
        available: Math.max(0, currentStock - minStock)
      };
    }

    console.log(`Loaded ${Object.keys(stock).length} brochures from stock sheet`);
    return stock;
  } catch (error) {
    const serviceEmail = await getServiceAccountEmail();
    
    if (error.message.includes('not found') || error.message.includes('not supported')) {
      console.error('═══════════════════════════════════════════════════════');
      console.error('ERROR: Cannot access Google Sheet');
      console.error('═══════════════════════════════════════════════════════');
      console.error(`Spreadsheet ID: ${SPREADSHEET_ID}`);
      console.error(`Looking for sheet: "${STOCK_SHEET_NAME}"`);
      console.error('');
      console.error('Possible issues:');
      console.error('1. Service account does NOT have access to the spreadsheet');
      console.error(`   Service account email: ${serviceEmail}`);
      console.error('   → Share the spreadsheet with this email and give Editor access');
      console.error('');
      console.error('2. Sheet name does not match');
      const availableSheets = await getSheetNames();
      if (availableSheets.length > 0) {
        console.error(`   Available sheets: ${availableSheets.join(', ')}`);
        console.error(`   Update STOCK_SHEET_NAME in .env to match one of these`);
      } else {
        console.error('   Could not retrieve sheet list (access issue)');
      }
      console.error('');
      console.error('3. Spreadsheet ID is incorrect');
      console.error('   → Check GOOGLE_SHEET_ID in .env file');
      console.error('═══════════════════════════════════════════════════════');
    } else if (error.message.includes('permission') || error.message.includes('access')) {
      console.error('Access denied. Service account email:', serviceEmail);
      console.error('Make sure this email has Editor access to the spreadsheet');
    } else {
      console.error('Error reading stock from Google Sheets:', error.message);
    }
    throw error;
  }
}

export async function updateStock(brochureCode, newStock) {
  try {
    const sheets = await getSheets();
    const stockData = await getStock();
    
    if (!stockData[brochureCode]) {
      throw new Error(`Brochure code ${brochureCode} not found`);
    }

    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${STOCK_SHEET_NAME}!A:Z`,
    });

    const rows = response.data.values || [];
    const headers = rows[0];
    const stockColumnIndex = findColumnIndex(headers, 'STOCK');
    const brochureIdIdx = findColumnIndex(headers, 'BROCHURE ID');
    const languageIdx = findColumnIndex(headers, 'LANGUAGE');

    if (stockColumnIndex < 0) {
      throw new Error('STOCK column not found in spreadsheet');
    }

    const brochureInfo = stockData[brochureCode];
    let rowIndex = -1;
    for (let i = 1; i < rows.length; i++) {
      const rowBrochureName = (rows[i][brochureIdIdx] || rows[i][0] || '').toString().trim();
      const rowLanguage = languageIdx >= 0 ? (rows[i][languageIdx] || '').toString().trim() : '';
      
      if (rowBrochureName === brochureInfo.name && rowLanguage === brochureInfo.language) {
        rowIndex = i + 1;
        break;
      }
    }

    if (rowIndex === -1) {
      throw new Error(`Row not found for brochure: ${brochureCode}`);
    }

    const stockValue = newStock !== null && newStock !== undefined ? newStock : 0;
    
    await sheets.spreadsheets.values.update({
      spreadsheetId: SPREADSHEET_ID,
      range: `${STOCK_SHEET_NAME}!${getColumnLetter(stockColumnIndex)}${rowIndex}`,
      valueInputOption: 'RAW',
      resource: {
        values: [[stockValue]],
      },
    });

    return true;
  } catch (error) {
    console.error('Error updating stock in Google Sheets:', error.message);
    throw error;
  }
}

export async function addLog(userId, username, firstName, brochureCode, action, quantity) {
  try {
    const sheets = await getSheets();
    const now = new Date();
    const dateStr = `${now.getDate().toString().padStart(2, '0')}.${(now.getMonth() + 1).toString().padStart(2, '0')}.${now.getFullYear().toString().slice(-2)}`;
    
    const userName = firstName || username || `User ${userId}`;
    const brochureName = brochureCode.split(' (')[0];
    const actionValue = action === 'Taken' ? `-${quantity}` : `+${quantity}`;
    
    const stock = await getStock();
    const stockLeft = stock[brochureCode]?.current || 0;

    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: `${LOG_SHEET_NAME}!A:E`,
      valueInputOption: 'RAW',
      resource: {
        values: [[
          userName,
          brochureName,
          actionValue,
          dateStr,
          stockLeft
        ]],
      },
    });

    return true;
  } catch (error) {
    console.error('Error adding log to Google Sheets:', error.message);
    throw error;
  }
}

function findColumnIndex(headers, searchText) {
  return headers.findIndex(h => 
    h && h.toString().toLowerCase().includes(searchText.toLowerCase())
  );
}

function getColumnLetter(columnIndex) {
  let result = '';
  let index = columnIndex;
  while (index >= 0) {
    result = String.fromCharCode(65 + (index % 26)) + result;
    index = Math.floor(index / 26) - 1;
  }
  return result;
}

export async function getCountries() {
  try {
    const stock = await getStock();
    const languages = new Set();
    Object.values(stock).forEach(item => {
      if (item.language) {
        languages.add(item.language);
      }
    });
    return Array.from(languages).sort();
  } catch (error) {
    console.error('Error getting languages:', error.message);
    return [];
  }
}

export async function getBrochuresByCountry(language) {
  try {
    const stock = await getStock();
    return Object.values(stock)
      .filter(item => item.language === language)
      .map(item => item.code)
      .sort();
  } catch (error) {
    console.error('Error getting brochures by language:', error.message);
    return [];
  }
}

export async function getAccessList() {
  try {
    const sheets = await getSheets();
    const ACCESS_SHEET_NAME = 'Access';
    
    const availableSheets = await getSheetNames();
    if (!availableSheets.includes(ACCESS_SHEET_NAME)) {
      console.warn(`Sheet "${ACCESS_SHEET_NAME}" not found. Using empty access lists.`);
      return { users: [], admins: [] };
    }
    
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${ACCESS_SHEET_NAME}!A:B`,
    });

    const rows = response.data.values || [];
    if (rows.length === 0) {
      return { users: [], admins: [] };
    }

    const users = [];
    const admins = [];

    const startIndex = rows.length > 0 && 
                      (rows[0][0]?.toString().toLowerCase().includes('user name') || 
                       rows[0][1]?.toString().toLowerCase().includes('admin name')) ? 1 : 0;

    for (let i = startIndex; i < rows.length; i++) {
      const row = rows[i];
      const userName = row[0] ? row[0].toString().trim() : '';
      const adminName = row[1] ? row[1].toString().trim() : '';

      if (userName && userName !== '' && !userName.toLowerCase().includes('user name')) {
        users.push(userName);
      }
      
      if (adminName && adminName !== '' && !adminName.toLowerCase().includes('admin name')) {
        admins.push(adminName);
      }
    }

    return { users, admins };
  } catch (error) {
    console.error('Error reading access list from Google Sheets:', error.message);
    return { users: [], admins: [] };
  }
}

