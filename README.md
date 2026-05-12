# Job Tracker Chrome Extension

Save LinkedIn job applications to your tracker API with one click.

## Install (Chrome / Edge / Brave)

1. Open Chrome and go to: `chrome://extensions`
2. Enable **Developer Mode** (toggle in top-right)
3. Click **Load unpacked**
4. Select the `job-tracker-extension` folder
5. The ◈ icon appears in your toolbar — pin it for easy access

## How to use

1. Start your Spring Boot backend (`mvn spring-boot:run` or `docker-compose up`)
2. Browse to any LinkedIn job posting: `linkedin.com/jobs/view/...`
3. Click the ◈ extension icon
4. Fields auto-fill from the page — edit if needed
5. Click **Save Application** → done

## What it auto-extracts

| Field    | Source |
|----------|--------|
| Role     | Job title `<h1>` |
| Company  | Company name element |
| Location | Location bullet |
| URL      | Cleaned job URL (tracking params removed) |
| Salary   | Parsed if shown on the page |

## API URL setting

By default the extension posts to `http://localhost:8080`.
If your backend runs on a different port, change it in the
small settings row at the bottom of the popup and click Save.

## Status dot (top right of popup)

| Color  | Meaning |
|--------|---------|
| 🟡 Pulsing | Checking API |
| 🟢 Green   | API connected |
| 🔴 Red     | API unreachable — start your backend |
