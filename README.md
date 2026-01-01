# Brochure Bot

Telegram bot for managing brochure stock with role-based access control and Google Sheets integration.

## Features

### Core Functionality
- **Private bot**: Access control via Google Sheets (username/first name based)
- **Role-based access**: Admin and User roles managed through Google Sheets
- **Google Sheets integration**: Real-time stock data synchronization
- **Dynamic country/language selection**: Automatically generated from stock data
- **Brochure management**: Work with specific brochure codes
- **Stock operations**: Take/Return brochures with interactive counter
- **Admin panel**: Direct stock addition with preset or custom amounts
- **Comprehensive logging**: All actions logged to Google Sheets with user details
- **Stock overview**: View all current stock at once
- **Smart message management**: Automatic cleanup of old messages (older than 2 minutes)

### User Features
- **Interactive counter**: Use "Add +" and "Left -" buttons to adjust quantity before confirming
- **Take brochures**: Decrease stock when taking items
- **Return brochures**: Increase stock when returning items
- **Stock validation**: Prevents taking more than available stock
- **Real-time updates**: Stock data refreshed from Google Sheets on each operation

### Admin Features
- **Add stock**: Directly add stock to any brochure
- **Quick amounts**: Preset buttons (1, 5, 10, 20, 50) for fast stock addition
- **Custom amounts**: Enter any custom amount to add
- **Full access**: Admins have all user features plus admin panel

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Create `.env` File

Create a `.env` file in the project root with the following variables:

```env
# Telegram Bot Configuration
BOT_TOKEN=your_telegram_bot_token_here

# Google Sheets Configuration
GOOGLE_SHEET_ID=your_google_sheet_id_here
STOCK_SHEET_NAME=Stock
LOG_SHEET_NAME=Log

# Google Service Account (choose one option)
# Option A: Use file path (recommended)
GOOGLE_SERVICE_ACCOUNT_PATH=./credentials.json

# Option B: Use JSON string (must be on one line)
# GOOGLE_SERVICE_ACCOUNT={"type":"service_account",...}
```

### 3. Configure Google Sheets API

**📖 Detailed step-by-step guide:** See [GOOGLE_SETUP.md](GOOGLE_SETUP.md) for complete instructions.

**Quick steps:**

1. **Create Google Cloud Project**
   - Go to [Google Cloud Console](https://console.cloud.google.com/)
   - Create a new project

2. **Enable Google Sheets API**
   - Navigate to "APIs & Services" → "Library"
   - Search for "Google Sheets API" and enable it

3. **Create Service Account**
   - Go to "APIs & Services" → "Credentials"
   - Create a service account
   - Download JSON key file

4. **Share Google Sheet**
   - Open your Google Sheet
   - Share it with the service account email (from JSON file)
   - Give "Editor" permissions

5. **Add Credentials to .env**
   - Use `GOOGLE_SERVICE_ACCOUNT_PATH=./credentials.json` (recommended)
   - Or paste JSON as `GOOGLE_SERVICE_ACCOUNT` (must be one line)

### 4. Configure Google Sheets

Your Google Sheet must have the following structure:

#### Stock Sheet
Create a sheet named "Stock" (or set `STOCK_SHEET_NAME` in `.env`) with these columns:

| BROCHURE ID | LANGUAGE | STOCK | MINIMUM STOCK LEFT |
|-------------|----------|-------|-------------------|
| Safety brochure | ENG | 50 | 5 |
| Best practices | FR | 30 | 3 |

**Column names are case-insensitive** - the bot will find them automatically.

#### Access Sheet
Create a sheet named "Access" with two columns:

| User Name | Admin Name |
|-----------|------------|
| john_doe | admin_user |
| jane_smith | |

- **Column A (User Name)**: Regular users (can take/return brochures)
- **Column B (Admin Name)**: Admin users (can add stock + all user features)
- Users are matched by **username** or **first name** (case-insensitive)
- If a user is in Admin Name column, they automatically have user access too

#### Log Sheet
Create a sheet named "Log" (or set `LOG_SHEET_NAME` in `.env`). The bot will automatically populate it with:

| User Name | Brochure Name | Action | Date | Stock Left |
|-----------|---------------|--------|------|------------|
| John Doe | Safety brochure | -5 | 30.12.24 | 45 |
| Admin User | Best practices | +10 | 30.12.24 | 40 |

### 5. Run the Bot

```bash
npm start
```

For development with auto-reload:
```bash
npm run dev
```

## Usage Guide

### Getting Started

1. **Start the bot**: Send `/start` command
2. **Get your ID**: Send `/myid` to see your Telegram ID, username, and first name
3. **Add yourself to Access sheet**: 
   - Add your username or first name to the "Access" sheet in Google Sheets
   - Column A for regular access, Column B for admin access

### Taking Brochures

1. Select a language/country from the main menu
2. Select a brochure from the list (shows current stock)
3. Use **"Add +"** button to increase the counter
4. Use **"Left -"** button to decrease the counter
5. Click **"Take"** to confirm and decrease stock
6. Stock is updated in Google Sheets and action is logged

**Rules:**
- Counter must be greater than 0
- Cannot take more than available stock (will go to 0, but not negative)
- Stock can go to 0 (minimum stock is informational only)

### Returning Brochures

1. Select a language/country from the main menu
2. Select a brochure from the list
3. Use **"Add +"** to set the return quantity
4. Click **"Return"** to confirm and increase stock
5. Stock is updated and action is logged

### Viewing All Stock

- Click **"Show All Stock"** button from the main menu
- See complete stock overview organized by language/country
- Stock message auto-deletes after 1 minute
- Main menu appears immediately after

### Admin Functions

**Adding Stock (Admins only):**

1. Click **"Admin: Add Stock"** from the main menu
2. Select a language/country
3. Select a brochure
4. Choose amount:
   - **Quick buttons**: 1, 5, 10, 20, 50
   - **Custom amount**: Enter any number
5. Stock is updated and action is logged as "Admin Added"

## Commands

- `/start` - Start the bot and show main menu
- `/myid` - Get your Telegram ID, username, and first name (for adding to Access sheet)

## Message Management

The bot automatically manages messages to keep the chat clean:

- **Immediate cleanup**: When a new menu is shown, previous menus are deleted
- **Automatic cleanup**: Messages older than 2 minutes are automatically deleted
- **Stock messages**: "Show All Stock" messages are deleted after 1 minute
- **History tracking**: Only the most recent menu message is kept visible

## Google Sheets Structure Details

### Stock Sheet Format

The bot looks for these column headers (case-insensitive, partial matches work):
- **BROCHURE ID** or first column: Brochure name/code
- **LANGUAGE**: Language/country code (e.g., ENG, FR, DE)
- **STOCK**: Current stock quantity (will be updated by bot)
- **MINIMUM STOCK LEFT**: Minimum stock threshold (informational, doesn't block operations)

**Example:**
```
BROCHURE ID                    | LANGUAGE | STOCK | MINIMUM STOCK LEFT
Safety brochure               | ENG      | 50    | 5
Best practices when working   | FR       | 30    | 3
Industrial Solutions          | DE       | 20    | 2
```

### Access Sheet Format

Simple two-column format:
- **Column A**: Regular user names (username or first name)
- **Column B**: Admin user names (username or first name)

**Matching:**
- Bot matches by username (`@username`) or first name
- Matching is case-insensitive
- If name appears in Admin column, user gets admin access
- If Access sheet is empty or user not found, access is denied

### Log Sheet Format

Automatically created and populated:
- **Column A**: User name (first name or username)
- **Column B**: Brochure name (without language suffix)
- **Column C**: Action value (`-5` for taken, `+10` for returned/added)
- **Column D**: Date (DD.MM.YY format)
- **Column E**: Stock left after action

## Troubleshooting

### Access Denied
- Check that your username or first name is in the "Access" sheet
- Make sure the sheet name is exactly "Access" (case-sensitive)
- Verify Google Sheets API has access to the sheet

### Stock Not Updating
- Check that service account has "Editor" permissions on the sheet
- Verify `GOOGLE_SHEET_ID` is correct (from URL: `.../d/SHEET_ID/edit`)
- Check that `STOCK_SHEET_NAME` matches your sheet tab name

### Bot Not Responding
- Check `BOT_TOKEN` is correct
- Verify bot is running (`npm start`)
- Check console for error messages

### Google Sheets Errors
- See [GOOGLE_SETUP.md](GOOGLE_SETUP.md) for detailed troubleshooting
- Verify service account email has access to the spreadsheet
- Check that credentials file is correct and accessible

## Technical Details

### Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `BOT_TOKEN` | Yes | Telegram bot token from @BotFather |
| `GOOGLE_SHEET_ID` | Yes | Google Sheet ID from URL |
| `STOCK_SHEET_NAME` | No | Sheet tab name for stock (default: "Stock") |
| `LOG_SHEET_NAME` | No | Sheet tab name for logs (default: "Log") |
| `GOOGLE_SERVICE_ACCOUNT_PATH` | Yes* | Path to service account JSON file |
| `GOOGLE_SERVICE_ACCOUNT` | Yes* | Service account JSON as string (one line) |

*One of the Google Service Account options is required

### Dependencies

- `node-telegram-bot-api`: Telegram Bot API client
- `googleapis`: Google Sheets API client
- `dotenv`: Environment variable management

### Architecture

- **Polling mode**: Bot uses long polling to receive updates
- **Caching**: Stock data is cached and refreshed on operations
- **Message history**: Tracks bot messages for automatic cleanup
- **User sessions**: Maintains counters and state per user

## License

ISC

## Contributing

Feel free to submit issues and pull requests!
