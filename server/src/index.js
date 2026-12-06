import { createApp } from './app.js';

const port = Number(process.env.PORT || 4000);
createApp().listen(port, '127.0.0.1', () => {
  console.log(`Airline booking API  http://127.0.0.1:${port}`);
  console.log('Open the web app at  http://127.0.0.1:5173  while npm run dev is running.');
  console.log('Passenger  sandeep@lendi.ac.in  /  Sandeep@123');
  console.log('Admin      admin@lendi.ac.in    /  Admin@123');
});
