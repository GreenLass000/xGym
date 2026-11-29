// A deliberately in-memory client fixture, not the xGym client or secure storage.
export class SimulatedDevice {
 constructor(url){this.url=url;this.online=true;this.partitions=new Map();this.owner=null;this.token=null;}
 async request(path,body={}){const r=await fetch(this.url+path,{method:'POST',headers:{'content-type':'application/json',...(this.token?{authorization:`Bearer ${this.token}`}:{})},body:JSON.stringify(body)});return {status:r.status,...await r.json()};}
 select(owner,token){this.owner=owner;this.token=token;if(!this.partitions.has(owner))this.partitions.set(owner,{pending:[],consent:false});}
 async google(account){const {state}=await this.request('/google/start',{account});const {token}=await this.request('/google/callback',{state});this.select(account,token);}
 async email(email,password){const response=await this.request('/email/login',{email,password});if(response.token)this.select('B',response.token);return response;}
 get partition(){return this.partitions.get(this.owner);}
 get pending(){return this.partition.pending;}
 enqueue(operation){this.pending.push(structuredClone(operation));}
 async consent(enabled){const response=await this.request('/consent',{enabled});if(response.status===200)this.partition.consent=enabled;return response;}
 async list(){return this.request('/records/list');}
 async flush(){let sent=0;if(!this.online||!this.partition.consent)return {sent};while(this.pending.length){const response=await this.request('/records/write',this.pending[0]);if(response.status!==200)break;this.pending.shift();sent++;}return {sent};}
}
