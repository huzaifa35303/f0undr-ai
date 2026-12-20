import json
from pathlib import Path
import gguf
import numpy as np
import torch
from torch.nn import functional as F

torch.manual_seed(42)
torch.set_num_threads(4)
root = Path('models')
rows = json.loads((root / 'examples.json').read_text())
z, x = torch.load(root / 'states.pt', weights_only=True)
reader = gguf.GGUFReader(root / 'qwen.gguf')
tensors = {t.name:t for t in reader.tensors}
out = tensors.get('output.weight', tensors['token_embd.weight'])
scale = torch.tensor(tensors['output_norm.weight'].data)
labels = torch.tensor([t for row in rows for t in row['target']])
train = sum(len(row['target']) for row in rows if row['split']=='train')
identity = sum(len(row['target']) for row in rows if row['split']!='general')

def norm(x):
    return F.rms_norm(x, (1536,), scale, 1e-6)

def weights(indices):
    return torch.from_numpy(gguf.dequantize(out.data[indices],out.tensor_type).copy())

def evaluate(h):
    logits = torch.cat([F.linear(norm(h),weights(slice(i,i+4096))) for i in range(0,len(out.data),4096)],1)
    loss = F.cross_entropy(logits,labels,reduction='none')
    print('mean token NLL train/identity/general',*[round(float(y.mean()),4) for y in (loss[:train],loss[train:identity],loss[identity:])],flush=True)
    return logits

base = evaluate(x)
vocab = torch.cat([labels[:train],base[:train].topk(32).indices.flatten(),torch.randint(len(out.data),(1024,))]).unique()
head = weights(vocab.numpy())
y = torch.searchsorted(vocab,labels[:train])
rank = 8
a = torch.nn.Parameter(torch.randn(rank,z.shape[1])*0.01)
b = torch.nn.Parameter(torch.zeros(1536,rank))
optimizer = torch.optim.AdamW([a,b],lr=0.003)
for step in range(80):
    delta = F.linear(F.linear(z[:train],a),b)
    logits = F.linear(norm(x[:train]+delta),head)
    loss = F.cross_entropy(logits,y) + 0.1 * (delta.square().sum(1)/x[:train].square().sum(1)).mean()
    optimizer.zero_grad()
    loss.backward()
    optimizer.step()
    if step+1 in [10,25,50,80]:
        print('step',step+1,loss.item(),flush=True)
        with torch.no_grad():
            evaluate(x+F.linear(F.linear(z,a),b))
        writer = gguf.GGUFWriter(root/f'f0undr-{step+1}.gguf','qwen2')
        writer.add_string('general.type','adapter')
        writer.add_string('adapter.type','lora')
        writer.add_float32('adapter.lora.alpha',float(rank))
        writer.add_name('f0undr Chat v1')
        for key,value in [('a',a),('b',b)]:
            writer.add_tensor('blk.27.ffn_down.weight.lora_'+key,value.detach().numpy().astype(np.float16))
        writer.write_header_to_file()
        writer.write_kv_data_to_file()
        writer.write_tensors_to_file()
        writer.close()
