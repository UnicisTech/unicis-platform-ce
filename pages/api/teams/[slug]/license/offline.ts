import { licenseManagement } from '@/lib/licensing/management-server';

export const config = { api: { bodyParser: false }, maxDuration: 45 };
export default licenseManagement.offline;
