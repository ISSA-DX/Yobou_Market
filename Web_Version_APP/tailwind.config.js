/** @type {import('tailwindcss').Config} */
// The web version renders the shopper app's components, so it uses the shopper
// app's design tokens directly. (A copy here fell behind and broke the build.)
import shopper from '../APP_shopper_and_buyer/tailwind.config.js';

export default {
  ...shopper,
  content: ['./index.html', './src/**/*.{js,jsx}', '../APP_shopper_and_buyer/index.html', '../APP_shopper_and_buyer/src/**/*.{js,jsx}'],
};
