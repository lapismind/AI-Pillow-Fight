import {chooseBaseline} from './engine.mjs';
self.onmessage=e=>{try{const {id,state}=e.data;self.postMessage({id,action:chooseBaseline(state)})}catch(err){self.postMessage({id:e.data.id,error:String(err)})}};
