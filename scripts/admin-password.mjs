import {randomBytes,scryptSync} from 'node:crypto';
import {createInterface} from 'node:readline';
if(!process.stdin.isTTY)throw new Error('Use an interactive terminal so the password is not echoed.');
process.stdout.write('New admin password (hidden): ');
const rl=createInterface({input:process.stdin,output:process.stdout});rl._writeToOutput=()=>{};
rl.question('',password=>{rl.close();if(password.length<16)throw new Error('Use at least 16 characters');const salt=randomBytes(24).toString('hex');console.log('\nADMIN_PASSWORD_HASH='+salt+':'+scryptSync(password,salt,64).toString('hex'));});
