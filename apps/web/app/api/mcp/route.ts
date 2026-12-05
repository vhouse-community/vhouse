// A dedicated proxy keeps streaming MCP responses and protocol headers intact.
// Browser cookies are intentionally not forwarded: MCP uses OAuth bearer tokens.
export const runtime = 'nodejs';
const maxBytes = 4 * 1024 * 1024;
async function proxy(request: Request) {
  const headers = new Headers();
  for (const key of ['authorization','accept','content-type','mcp-protocol-version','mcp-session-id','mcp-method','mcp-name','last-event-id','origin','sec-fetch-site']) {
    const value=request.headers.get(key);if(value)headers.set(key,value);
  }
  const url = new URL(request.url);
  headers.set('X-Forwarded-Host', request.headers.get('host') ?? url.host);
  headers.set('X-Forwarded-Proto', url.protocol.slice(0,-1));
  let body: Uint8Array | undefined;
  if(request.method==='POST'){
    const reader=request.body?.getReader(),chunks:Uint8Array[]=[];let size=0;
    if(reader)for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>maxBytes){await reader.cancel();return new Response('Request too large',{status:413});}chunks.push(value);}
    body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
  }
  try {
    const upstream=await fetch(`${process.env.API_ORIGIN??'http://127.0.0.1:4000'}/mcp`,{method:request.method,headers,body:body as BodyInit|undefined,cache:'no-store',redirect:'manual',signal:request.signal});
    const resultHeaders=new Headers();
    for(const key of ['content-type','www-authenticate','mcp-session-id','mcp-protocol-version','allow','retry-after']){const value=upstream.headers.get(key);if(value)resultHeaders.set(key,value);}
    resultHeaders.set('Cache-Control','no-store');
    return new Response(upstream.body,{status:upstream.status,headers:resultHeaders});
  }catch{return Response.json({error:'upstream_unavailable'},{status:502});}
}
export const POST=proxy;
export const GET=proxy;
export const DELETE=proxy;
