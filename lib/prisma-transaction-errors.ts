/** Pure predicate shared with lazy license reads. Prisma's PostgreSQL adapter
 * can surface a commit-time serialization failure without the P2034 wrapper.
 */
export const isRetryableTransactionError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  if ('code' in error && error.code === 'P2034') return true;
  return (
    'name' in error &&
    error.name === 'DriverAdapterError' &&
    'cause' in error &&
    typeof error.cause === 'object' &&
    error.cause !== null &&
    'kind' in error.cause &&
    error.cause.kind === 'TransactionWriteConflict'
  );
};
