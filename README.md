# Slip Saathi
A voice help desk that fills bank cash deposit slips, cash withdrawal slips, Fixed Deposit (FD) forms, and Address Change request forms (plus upcoming "Coming Soon" services) for people who cannot read or write. Telugu, Hindi and Indian English.

## Run
    docker compose up --build
Open http://localhost:3000 in Google Chrome and allow the microphone.
Officer screen: http://localhost:3000/staff (passcode: demo123). No API keys needed.

## Try without speaking
Press "Test voice" (bottom right) and tap the sample phrases.
The demo account number has 12 digits (change it in Settings), for example 1234 5678 4521.

## Optional Gemini key
Copy .env.example to .env and set GEMINI_API_KEY. This turns on passbook photo reading and a natural voice for names and amounts. Without it, voice, buttons and keypad still work.

## Privacy
Demo data only. The server keeps token, type, masked account (last 4 digits), name, amount and any help message (long numbers hidden) in memory for 2 hours. No database. Chrome sends speech audio to Google. With a key, passbook photos and some text go to Google's Gemini API.

## Built with
React, TypeScript, Vite, Tailwind, Node 24, Express 5, Web Speech API, Gemini API (optional), Docker, Vitest, GitHub Actions.
