const ALREADY_EXISTS = 6;

/** Saves the start of a boarding, or its end. The two can arrive in either order, and a finished boarding never changes. */
export async function saveBoarding(db, record, country, now) {
  const ref = db.doc(`boardings/${record.id}`);
  if (!record.result) {
    return void await ref.create({ ...record, country, startedAt: now }).catch((error) => {
      if (error.code !== ALREADY_EXISTS) throw error;
    });
  }
  await db.runTransaction(async (transaction) => {
    const before = await transaction.get(ref);
    if (before.get('result')) return;
    transaction.set(ref, { ...record, country, startedAt: before.get('startedAt') ?? null, finishedAt: now });
  });
}
