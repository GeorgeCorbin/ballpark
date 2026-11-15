"""Gate production deployment to a successful, current main revision."""
import json,os,re,subprocess

def release_plan(event_name,event,repository,ref,sha,main_sha):
    if event_name=='workflow_run':
        run=event.get('workflow_run',{})
        if (run.get('name')!='Validate Ballpark' or run.get('conclusion')!='success'
            or run.get('event')!='push' or run.get('head_branch')!='main'
            or run.get('head_repository',{}).get('full_name')!=repository):
            return {'proceed':False,'reason':'Only successful push validation for this repository main can deploy.'}
        target=run.get('head_sha','');operation='deploy'
    elif event_name=='workflow_dispatch' and ref=='refs/heads/main':
        target=sha;operation=event.get('inputs',{}).get('operation','deploy')
        if operation not in {'deploy','verify','inspect','analytics','reset-test-data','rollback'}:
            return {'proceed':False,'reason':'Unknown maintenance operation.'}
    else:
        return {'proceed':False,'reason':'This event is not a production release trigger.'}
    if not isinstance(target,str) or not re.fullmatch('[0-9a-f]{40}',target):
        return {'proceed':False,'reason':'Invalid release revision.'}
    if operation=='deploy' and target!=main_sha:
        return {'proceed':False,'reason':'A newer main revision exists; skipping this superseded release.'}
    return {'proceed':True,'sha':target,'operation':operation,'reason':'Authorized main revision.'}

def main():
    repository=os.environ['GITHUB_REPOSITORY']
    # Arguments remain separate; no event data is evaluated as shell code.
    main_sha=subprocess.check_output(['gh','api',f'repos/{repository}/git/ref/heads/main','--jq','.object.sha'],text=True).strip()
    with open(os.environ['GITHUB_EVENT_PATH']) as f:event=json.load(f)
    plan=release_plan(os.environ['GITHUB_EVENT_NAME'],event,repository,os.environ['GITHUB_REF'],os.environ['GITHUB_SHA'],main_sha)
    print(plan['reason'])
    with open(os.environ['GITHUB_OUTPUT'],'a') as out:
        for key,value in plan.items():out.write(f'{key}={str(value).lower() if isinstance(value,bool) else value}\n')
    if not plan['proceed']:
        with open(os.environ['GITHUB_STEP_SUMMARY'],'a') as summary:summary.write('Deployment skipped: '+plan['reason']+'\n')

if __name__=='__main__':main()
