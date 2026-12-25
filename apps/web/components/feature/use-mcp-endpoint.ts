'use client';

import { useEffect, useState } from 'react';
import { validatedMcpEndpoint } from '../../lib/mcp-endpoint';

export function useMcpEndpointState() {
  const [state, setState] = useState({endpoint:'',failed:false});
  const [attempt,setAttempt]=useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setState({endpoint:'',failed:false});
    // OAuth audience must be discovered rather than guessed.
    async function loadEndpoint() {
      try {
        const response = await fetch('/.well-known/oauth-protected-resource/api/mcp', {
          cache:'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) throw new Error('MCP metadata unavailable');
        const { resource } = await response.json();
        const endpoint=validatedMcpEndpoint(resource,window.location.origin);
        if (!controller.signal.aborted) setState({endpoint,failed:false});
      } catch {
        if (!controller.signal.aborted) setState({endpoint:'',failed:true});
      }
    }
    void loadEndpoint();
    return () => controller.abort();
  }, [attempt]);
  return {...state,retry:()=>setAttempt(v=>v+1)};
}

export function useMcpEndpoint() {
  return useMcpEndpointState().endpoint;
}
