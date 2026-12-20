import json
from pathlib import Path
import gguf
import numpy as np
import torch
from torch.nn import functional as F

torch.set_num_threads(4)
torch.manual_seed(42)
root = Path('models')
rows = json.loads((root / 'examples.json').read_text())
reader = gguf.GGUFReader(root / 'qwen.gguf')
tensors = {t.name: t for t in reader.tensors}

def weight(name, indices=None):
    t = tensors[name]
    data = t.data if indices is None else t.data[indices]
    return torch.from_numpy(gguf.dequantize(data, t.tensor_type).copy()).float()

def norm(x, w):
    return F.rms_norm(x, (1536,), w, 1e-6)

def features():
    ids, pos, groups, predict = [], [], [], []
    for i, row in enumerate(rows):
        seq = row['prefix'] + row['target'][:-1]
        predict.extend(range(len(ids)+len(row['prefix'])-1, len(ids)+len(seq)))
        ids.extend(seq)
        groups.extend([i]*len(seq))
        pos.extend(range(len(seq)))
    group = torch.tensor(groups)
    mask = (group[:,None] == group[None,:]).tril()
    theta = torch.outer(torch.tensor(pos).float(), 1e6 ** (-torch.arange(64)/64))
    cos, sin = theta.cos()[None,:,:], theta.sin()[None,:,:]
    x = weight('token_embd.weight', ids)
    for i in range(28):
        def w(name):
            return weight(f'blk.{i}.'+name)
        h = norm(x, w('attn_norm.weight'))
        def projection(name):
            key = 'attn_'+name
            z = F.linear(h,w(key+'.weight'),w(key+'.bias')).view(len(ids),-1,128).transpose(0,1)
            if name == 'v':
                return z
            a,b = z.chunk(2,-1)
            return torch.cat([a*cos-b*sin,b*cos+a*sin],-1)
        q = projection('q')
        k,v = (projection(name).repeat_interleave(6,0) for name in ['k','v'])
        attn = F.scaled_dot_product_attention(q[None],k[None],v[None],attn_mask=mask)[0]
        x += F.linear(attn.transpose(0,1).reshape(len(ids),1536),w('attn_output.weight'))
        if i == 27:
            x = x[predict]
        h = norm(x,w('ffn_norm.weight'))
        z = F.silu(F.linear(h,w('ffn_gate.weight'))) * F.linear(h,w('ffn_up.weight'))
        x += F.linear(z,w('ffn_down.weight'))
        print('layer', i+1, flush=True)
    return z,x

z,x = features()
torch.save((z,x),root/'states.pt')
