@echo off
:: Set up or change the Gmail account quotes and invoices are sent from, and send a test email.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0installer\setup-email.ps1"
pause
