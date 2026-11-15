import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('release',pathlib.Path(__file__).parents[1]/'deploy/release.py');release=importlib.util.module_from_spec(spec);spec.loader.exec_module(release)
SHA='a'*40;OTHER='b'*40;REPO='GeorgeCorbin/ballpark'
def event():return {'workflow_run':{'name':'Validate Ballpark','conclusion':'success','event':'push','head_branch':'main','head_repository':{'full_name':REPO},'head_sha':SHA}}
class ReleaseTests(unittest.TestCase):
 def plan(self,e,tip=SHA):return release.release_plan('workflow_run',e,REPO,'refs/heads/main',OTHER,tip)
 def test_deploys_exact_tested_sha_and_forces_normal_deploy(self):
  e=event();e['inputs']={'operation':'reset-test-data'}
  self.assertEqual(self.plan(e),{'proceed':True,'sha':SHA,'operation':'deploy','reason':'Authorized main revision.'})
 def test_failed_cancelled_and_incomplete_validation_never_deploy(self):
  for conclusion in ['failure','cancelled','skipped',None]:
   e=event();e['workflow_run']['conclusion']=conclusion
   self.assertFalse(self.plan(e)['proceed'])
 def test_fork_pr_branch_and_unrelated_workflows_are_rejected(self):
  for patch in [{'head_repository':{'full_name':'attacker/ballpark'}},{'event':'pull_request'},{'head_branch':'feature'},{'name':'Another workflow'}]:
   e=event();e['workflow_run'].update(patch);self.assertFalse(self.plan(e)['proceed'])
 def test_superseded_success_does_not_roll_production_back(self):
  self.assertFalse(self.plan(event(),OTHER)['proceed'])
  # Same check runs just before SSH, after dependencies were installed.
  self.assertTrue(self.plan(event(),SHA)['proceed'])
  self.assertFalse(self.plan(event(),OTHER)['proceed'])
 def test_malformed_events_and_revisions_are_rejected(self):
  self.assertFalse(self.plan({})['proceed'])
  for sha in ['main','x'*40,'a'*39,'a'*40+'\nevil']:
   e=event();e['workflow_run']['head_sha']=sha;self.assertFalse(self.plan(e)['proceed'])
 def test_manual_maintenance_is_explicit_and_main_only(self):
  for operation in ['deploy','verify','inspect','analytics','reset-test-data','rollback']:
   p=release.release_plan('workflow_dispatch',{'inputs':{'operation':operation}},REPO,'refs/heads/main',SHA,SHA)
   self.assertTrue(p['proceed']);self.assertEqual(p['operation'],operation)
  self.assertFalse(release.release_plan('workflow_dispatch',{},REPO,'refs/heads/feature',SHA,SHA)['proceed'])
  self.assertFalse(release.release_plan('workflow_dispatch',{'inputs':{'operation':'unknown'}},REPO,'refs/heads/main',SHA,SHA)['proceed'])
  self.assertFalse(release.release_plan('push',{},REPO,'refs/heads/main',SHA,SHA)['proceed'])
 def test_manual_old_deploy_is_skipped_but_inspection_can_still_run(self):
  self.assertFalse(release.release_plan('workflow_dispatch',{'inputs':{'operation':'deploy'}},REPO,'refs/heads/main',SHA,OTHER)['proceed'])
  self.assertTrue(release.release_plan('workflow_dispatch',{'inputs':{'operation':'inspect'}},REPO,'refs/heads/main',SHA,OTHER)['proceed'])
if __name__=='__main__':unittest.main()
