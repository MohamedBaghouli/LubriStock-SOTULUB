import { archiveRoutes } from './routes/archives';
import { notificationRoutes } from './routes/notifications';
import { miseAJourNotifications } from './services/notifications';
import { compteRoutes } from './routes/compte';
import express from 'express';
import helmet from 'helmet';
import { demandeRoutes } from './routes/demandes';
import { maintenanceRoutes } from './routes/maintenance';
import { journalRoutes } from './routes/journal';
import { authRoutes } from './routes/auth';
import { catalogueRoutes } from './routes/catalogue';
import { stockRoutes } from './routes/stock';
import { inventaireRoutes } from './routes/inventaires';
import { rapportRoutes } from './routes/rapports';
import { commandeRoutes } from './routes/commandes';
import { iaRoutes } from './routes/ia';
import { authentifier } from './middleware/auth';
import { gestionErreurs } from './middleware/errors';

export const app = express();
app.set('trust proxy', 1); // behind nginx
app.use(helmet());
app.use(express.json({ limit: '200kb' }));
app.get('/api/health', (_req, res) => { res.json({ ok: true }); });
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET' && !/^\/(auth|notifications)(\/|$)/.test(req.path)) {
    res.once('finish', () => {
      if (res.statusCode < 300) miseAJourNotifications();
    });
  }
  next();
});
app.use('/api', authRoutes);
app.use('/api', authentifier, notificationRoutes, archiveRoutes, compteRoutes, journalRoutes, catalogueRoutes, stockRoutes,
  inventaireRoutes, rapportRoutes, commandeRoutes, demandeRoutes, maintenanceRoutes, iaRoutes);
app.use(gestionErreurs);
