import importlib.util,json,pathlib,tempfile,unittest
from unittest.mock import patch,Mock
spec=importlib.util.spec_from_file_location('recovery',pathlib.Path(__file__).parents[1]/'deploy/recovery.py');m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class RecoveryTests(unittest.TestCase):
 def test_ciphertext_authentication_rejects_changes_before_decrypting(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);key=root/'key';key.write_text('a'*64);file=root/'backup.dump.enc';file.write_bytes(b'ciphertext')
   with patch.object(m,'KEY',key):
    mac=m.digest(file,'ballpark');file.with_suffix('.json').write_text(json.dumps({'database':'ballpark','hmac_sha256':mac}))
    file.write_bytes(b'tampered')
    with patch.object(m.subprocess,'run') as run:
     with self.assertRaisesRegex(RuntimeError,'authentication'):m.verify_backup(file)
     run.assert_not_called()
    self.assertNotEqual(mac,m.digest(file,'ballpark_umami'))
 def test_unknown_databases_are_not_decrypted(self):
  with tempfile.TemporaryDirectory() as tmp:
   file=pathlib.Path(tmp)/'x.enc';file.with_suffix('.json').write_text(json.dumps({'database':'other-app','hmac_sha256':'x'}))
   with patch.object(m.subprocess,'run') as run:
    with self.assertRaises(RuntimeError):m.verify_backup(file)
    run.assert_not_called()
 def test_backup_errors_never_delete_previous_backups(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);old=root/'old-deploy-ballpark.dump.enc';old.write_bytes(b'last-good')
   proc=Mock(stdout=Mock());proc.wait.return_value=1
   with patch.object(m,'BACKUPS',root),patch.object(m.subprocess,'Popen',return_value=proc),patch.object(m.subprocess,'run',return_value=Mock(returncode=1)):
    with self.assertRaises(RuntimeError):m.backup('deploy')
   self.assertEqual(old.read_bytes(),b'last-good');self.assertEqual(list(root.glob('*.partial')),[])
 def test_unrelated_runtime_is_never_snapshotted(self):
  with patch.object(m.subprocess,'check_output',return_value=json.dumps([{'name':'ballpark','pm2_env':{'pm_cwd':'/srv/other-app'}}]).encode()):
   with self.assertRaisesRegex(RuntimeError,'Unexpected'):m.active_dir()
 def test_pm2_version_notice_does_not_break_runtime_discovery(self):
  def pm2_output(args,**kwargs):
   processes=json.dumps([{'name':'ballpark','pm2_env':{'pm_cwd':'/srv/ballpark'}}])
   # PM2 writes this notice to stdout after its CLI package has been upgraded.
   notice='\n>>>> In-memory PM2 is out-of-date, do:\n>>>> $ pm2 update\n'
   return (processes if '--silent' in args else notice+processes).encode()
  with patch.object(m.subprocess,'check_output',side_effect=pm2_output):
   self.assertEqual(m.active_dir(),m.ROOT)
 def test_invalid_pm2_output_still_stops_recovery(self):
  with patch.object(m.subprocess,'check_output',return_value=b'not a process list'):
   with self.assertRaises(json.JSONDecodeError):m.active_dir()
 def test_rollback_path_cannot_escape_release_directory(self):
  with tempfile.TemporaryDirectory() as tmp:
   state=pathlib.Path(tmp)/'state.json';state.write_text(json.dumps({'previous_runtime':'/srv/other-app'}))
   with patch.object(m,'STATE',state),patch.object(m,'run') as run:
    with self.assertRaisesRegex(RuntimeError,'Invalid rollback'):m.rollback()
    run.assert_not_called()
 def test_previous_runtime_is_started_and_saved_without_database_restore(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp);target=root/'releases'/'good';(target/'.next').mkdir(parents=True);(target/'.next/BUILD_ID').write_text('good');state=root/'state.json';state.write_text(json.dumps({'previous_runtime':str(target)}))
   with patch.object(m,'RELEASES',root/'releases'),patch.object(m,'STATE',state),patch.object(m.shutil,'chown'),patch.object(m,'healthy'),patch.object(m,'run') as run:
    m.rollback()
    calls=run.call_args_list
    self.assertEqual(calls[0].args[0][-2:],['delete','ballpark']);self.assertIn('start',calls[1].args[0]);self.assertEqual(calls[2].args[0][-1],'save')
    config=json.loads((target/'recovery.config.json').read_text());self.assertEqual(config['apps'][0]['cwd'],str(target));self.assertEqual(config['apps'][0]['name'],'ballpark')
    self.assertNotIn('pg_restore',str(calls))
 def test_restore_drills_only_target_fresh_disposable_databases(self):
  with tempfile.TemporaryDirectory() as tmp:
   root=pathlib.Path(tmp)
   for db in ['ballpark','ballpark_umami']:(root/f'20261115-deploy-{db}.dump.enc').write_bytes(b'test')
   proc=Mock(stdout=Mock());proc.wait.return_value=0
   with patch.object(m,'BACKUPS',root),patch.object(m,'verify_backup'),patch.object(m,'run') as run,patch.object(m.subprocess,'Popen',return_value=proc),patch.object(m.subprocess,'run',return_value=Mock(returncode=0)) as restore:
    m.verify_restore()
    for call in restore.call_args_list:
     target=next(arg for arg in call.args[0] if arg.startswith('--dbname='));self.assertTrue(target.startswith('--dbname=ballpark_restore_check_'))
    for call in run.call_args_list:self.assertTrue(call.args[0][-1].startswith('ballpark_restore_check_'))
if __name__=='__main__':unittest.main()
