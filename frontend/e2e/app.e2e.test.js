import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Builder, By, until } from 'selenium-webdriver';
import chrome from 'selenium-webdriver/chrome.js';

const BASE_URL = process.env.E2E_BASE_URL ?? 'http://localhost:8080';

describe('hall dining in a real browser', () => {
  let driver;
  const email = `e2e-${Date.now()}@ruet.ac.bd`;
  const password = 'secret123';

  const flashText = () => driver.wait(until.elementLocated(By.css('#flash')), 5000).getText();
  const waitForFlash = (pattern) =>
    driver.wait(async () => pattern.test(await driver.findElement(By.css('#flash')).getText()), 10_000);

  beforeAll(async () => {
    const options = new chrome.Options().addArguments('--headless=new', '--no-sandbox', '--window-size=1200,900');
    driver = await new Builder().forBrowser('chrome').setChromeOptions(options).build();
  });

  afterAll(async () => {
    await driver?.quit();
  });

  it('registers a new member', async () => {
    await driver.get(BASE_URL);
    const form = await driver.wait(until.elementLocated(By.css('#register')), 10_000);
    await form.findElement(By.name('name')).sendKeys('E2E Student');
    await form.findElement(By.name('email')).sendKeys(email);
    await form.findElement(By.name('password')).sendKeys(password);
    await form.findElement(By.css('button')).click();
    await waitForFlash(/Registered/);
    expect(await flashText()).toContain(email);
  });

  it('logs in and lands on the dining screen', async () => {
    const form = await driver.findElement(By.css('#login'));
    await form.findElement(By.name('email')).sendKeys(email);
    await form.findElement(By.name('password')).sendKeys(password);
    await form.findElement(By.css('button')).click();
    await driver.wait(until.elementLocated(By.css('header')), 10_000);
    expect(await driver.findElement(By.css('header')).getText()).toContain('E2E Student');
    await driver.wait(until.elementLocated(By.css('.cards')), 10_000);
  });

  it('recharges the wallet with bKash', async () => {
    await driver.findElement(By.css('[data-tab="wallet"]')).click();
    const form = await driver.wait(until.elementLocated(By.css('#recharge')), 10_000);
    await form.findElement(By.name('amount')).sendKeys('500');
    await form.findElement(By.css('button')).click();
    await waitForFlash(/৳500 added to your wallet/);
  });

  it('buys a meal token for tomorrow', async () => {
    await driver.findElement(By.css('[data-tab="dining"]')).click();
    const button = await driver.wait(until.elementLocated(By.css('[data-buy="meal"][data-meal="both"]')), 10_000);
    await button.click();
    await waitForFlash(/Bought regular token/);
  });

  it('shows the recharge and the meal in the history', async () => {
    await driver.findElement(By.css('[data-tab="history"]')).click();
    await driver.wait(until.elementLocated(By.css('#out table')), 10_000);
    await driver.wait(async () => /meal/i.test(await driver.findElement(By.css('#out')).getText()), 10_000);
    const text = await driver.findElement(By.css('#out')).getText();
    expect(text).toMatch(/recharge/i);
    expect(text).toMatch(/−৳/);
  });

  it('logs out', async () => {
    await driver.findElement(By.id('logout')).click();
    await driver.wait(until.elementLocated(By.css('#login')), 5000);
  });
});
