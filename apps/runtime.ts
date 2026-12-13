export type Mode = 'live'|'simulation';
export function operatingMode(env: NodeJS.ProcessEnv=process.env):Mode {
 const mode=env.OPERATING_MODE ?? (env.NODE_ENV==='production'?undefined:'simulation');
 if(mode!=='live'&&mode!=='simulation')throw new Error('Set OPERATING_MODE to live or simulation');
 return mode;
}
export function validateRuntime(service:'api'|'bff', env:NodeJS.ProcessEnv=process.env){
 const mode=operatingMode(env);
 if(mode==='live'||env.NODE_ENV==='production'){
 const required=service==='api'?['DATABASE_URL','API_SERVICE_KEY','TELEMETRY_API_KEY']:['API_BASE_URL','API_SERVICE_KEY','JWT_SECRET','BFF_USERS','KAFKA_BROKERS','REDIS_URL','MONGO_URL'];
 for(const key of required)if(!env[key]?.trim()|| (key.endsWith('KEY')||key==='JWT_SECRET')&&env[key]!.length<32)throw new Error('Missing or weak '+key);
 if(env.STORE&&env.STORE!=='postgres'||env.DEMO_CLOCK==='1'||env.CORS_ORIGIN==='*')throw new Error('Unsafe runtime configuration');
 if(service==='api'&&env.API_SERVICE_KEY===env.TELEMETRY_API_KEY||service==='bff'&&env.API_SERVICE_KEY===env.JWT_SECRET)throw new Error('Use independent credentials');
 }
 return mode;
}
