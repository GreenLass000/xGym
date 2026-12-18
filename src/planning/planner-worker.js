import {proposeBlock} from './planner.js';
self.onmessage=({data})=>{
 try{self.postMessage({result:proposeBlock(...data)});}
 catch(error){self.postMessage({error:error?.message??String(error)});}
};
