import {execSync} from 'node:child_process';
for(const cmd of ['git branch --show-current','git log -1 --oneline','git status --short']){try{console.log(execSync(cmd,{encoding:'utf8'}).trim())}catch{}}
console.log('Read AGENTS.md, TODO.md and docs/SESSION_HANDOFF.md before changes.');
