router.post('/apps/:appId/update/complete', requireUser, async (req, res) => {
  const versionCode = Number(req.body?.versionCode);

  if (!Number.isSafeInteger(versionCode) || versionCode < 1) {
    return res.status(400).json({ error: 'Provide the installed version code.' });
  }

  let connection;

  try {
    const pool = poolOf();
    connection = await pool.getConnection();
    await connection.beginTransaction();

    const [rows] = await connection.execute(
      `SELECT a.id AS application_id,
              av.id AS version_id,
              av.version_name,
              av.package_url,
              installed.version_code AS installed_version_code
       FROM user_installed_apps ui
       JOIN applications a ON a.id = ui.application_id
       JOIN app_versions installed
         ON installed.id = ui.installed_version_id
       JOIN app_versions av
         ON av.application_id = a.id
        AND av.version_code = ?
        AND av.status = 'approved'
       WHERE ui.user_id = ?
         AND a.public_id = ?
         AND a.status = 'published'
         AND av.version_code > installed.version_code
         AND EXISTS (
           SELECT 1 FROM downloads dl
           WHERE dl.user_id = ?
             AND dl.application_id = a.id
             AND dl.version_id = av.id
             AND dl.source = 'update'
         )
       FOR UPDATE`,
      [versionCode, req.user.id, req.params.appId, req.user.id]
    );

    const release = rows[0];

    if (!release || !release.package_url || !isHttpsUrl(release.package_url)) {
      await connection.rollback();

      return res.status(409).json({
        error: 'No matching approved update download was found.'
      });
    }

    await connection.execute(
      `UPDATE user_installed_apps
       SET installed_version_id = ?,
           updated_at = CURRENT_TIMESTAMP
       WHERE user_id = ? AND application_id = ?`,
      [release.version_id, req.user.id, release.application_id]
    );

    await connection.commit();

    return res.json({
      message: `AppVerse marked ${release.version_name} as installed.`
    });
  } catch (error) {
    if (connection) await connection.rollback();

    return handleError(res, error, 'Could not confirm the installed update.');
  } finally {
    connection?.release();
  }
});