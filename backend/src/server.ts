import { miseAJourNotifications } from './services/notifications';
import { app } from './app';
import { config } from './config';
app.listen(config.port, () => console.log(`API prête sur le port ${config.port}`));

miseAJourNotifications();
setInterval(miseAJourNotifications, 60000).unref();
