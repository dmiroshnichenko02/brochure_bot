# Google Sheets API Setup Guide

## Step-by-Step Instructions

### 1. Create Google Cloud Project

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Click on the project dropdown at the top
3. Click "New Project"
4. Enter project name: `brochure-bot` (or any name you prefer)
5. Click "Create"
6. Wait for project creation and select it

### 2. Enable Google Sheets API

1. In the left sidebar, go to **"APIs & Services"** → **"Library"**
2. Search for **"Google Sheets API"**
3. Click on **"Google Sheets API"**
4. Click the **"Enable"** button
5. Wait for the API to be enabled

### 3. Create Service Account

1. Go to **"APIs & Services"** → **"Credentials"**
2. Click **"Create Credentials"** at the top
3. Select **"Service Account"**
4. Fill in:
   - **Service account name**: `brochure-bot-service` (or any name)
   - **Service account ID**: Will be auto-generated
5. Click **"Create and Continue"**
6. Skip optional steps (click "Continue" or "Done")

### 4. Create and Download JSON Key

1. Click on the service account you just created
2. Go to the **"Keys"** tab
3. Click **"Add Key"** → **"Create new key"**
4. Select **"JSON"** format
5. Click **"Create"**
6. A JSON file will be downloaded automatically (save it securely!)

### 5. Get Service Account Email

1. In the service account details page, you'll see the **"Email"** field
2. Copy this email address (it looks like: `brochure-bot-service@your-project.iam.gserviceaccount.com`)
3. You'll need this email in the next step

### 6. Share Google Sheet with Service Account

1. Open your Google Sheet
2. Click the **"Share"** button (top right)
3. In the "Add people and groups" field, paste the service account email
4. Set permission to **"Editor"**
5. **Uncheck** "Notify people" (service account doesn't need notifications)
6. Click **"Share"**

### 7. Add Credentials to .env File

**Option A: Using a file path (RECOMMENDED - Easier)**

1. Copy the downloaded JSON file to your project folder (e.g., `credentials.json`)
2. Add it to `.gitignore` to keep it secure:
   ```
   credentials.json
   ```
3. In your `.env` file, add:
   ```
   GOOGLE_SERVICE_ACCOUNT_PATH=./credentials.json
   ```
   Or use the full path:
   ```
   GOOGLE_SERVICE_ACCOUNT_PATH=
   ```

**Option B: Using JSON string in .env**

1. Open the downloaded JSON file (from Step 4)
2. Copy the **entire JSON content** (all of it, including curly braces)
3. Open your `.env` file
4. Add or update the line:
   ```
   GOOGLE_SERVICE_ACCOUNT={"type":"service_account","project_id":"your-project-id",...}
   ```

**Important for Option B:** 
- Paste the JSON as a **single line** (remove all line breaks)
- Make sure all quotes inside JSON are properly escaped
- The entire JSON should be the value after the `=` sign
- If you get JSON parsing errors, use Option A instead (file path)

### Example .env entries:

**Using file path (Option A - Recommended):**
```
GOOGLE_SERVICE_ACCOUNT_PATH=./credentials.json
```

### Troubleshooting

**Problem:** "Google Service Account credentials not configured" or JSON parsing errors
- **Solution:** 
  - Use `GOOGLE_SERVICE_ACCOUNT_PATH` instead (Option A) - it's easier and avoids JSON escaping issues
  - Or make sure the JSON is correctly formatted and properly escaped in `.env` if using Option B
  - Check that the JSON file exists if using file path option

**Problem:** "Access denied" or "Permission denied"
- **Solution:** Make sure you shared the Google Sheet with the service account email (Step 6)

**Problem:** "Spreadsheet not found"
- **Solution:** Check that `GOOGLE_SHEET_ID` is correct (the ID between `/d/` and `/edit` in the URL)

**Problem:** "Sheet not found"
- **Solution:** Check that `STOCK_SHEET_NAME` and `LOG_SHEET_NAME` match the exact names of your sheet tabs

