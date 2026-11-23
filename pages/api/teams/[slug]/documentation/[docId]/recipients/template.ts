import { documentationRoute } from '@/lib/documentation/api';
import { ROSTER_CSV_TEMPLATE } from '@/lib/documentation/csv';

export default documentationRoute(
  {
    GET: async (_req, res) => {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="roster-template.csv"'
      );
      return res.status(200).send(ROSTER_CSV_TEMPLATE);
    },
  },
  { permissions: { GET: 'share' } }
);
