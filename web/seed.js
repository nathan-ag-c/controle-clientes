/* Dados FICTÍCIOS só para o modo demonstração. Os dados reais NÃO ficam no repositório (são importados por arquivo). */
window.SEED = {
 "clientes": [
  {
   "id": "d1",
   "nome": "Ana Exemplo",
   "telefone": "(21) 90000-0000",
   "email": "",
   "valor": 35,
   "diaVencimento": 5,
   "observacao": "",
   "ativo": true,
   "isento": false
  },
  {
   "id": "d2",
   "nome": "Bruno Teste",
   "telefone": "",
   "email": "",
   "valor": 35,
   "diaVencimento": 10,
   "observacao": "",
   "ativo": true,
   "isento": false
  },
  {
   "id": "d3",
   "nome": "Carla Demonstração",
   "telefone": "(21) 90000-0002",
   "email": "",
   "valor": 60,
   "diaVencimento": 10,
   "observacao": "",
   "ativo": true,
   "isento": false
  },
  {
   "id": "d4",
   "nome": "Diego Fictício",
   "telefone": "",
   "email": "",
   "valor": 35,
   "diaVencimento": 30,
   "observacao": "Cliente de demonstração",
   "ativo": true,
   "isento": false
  },
  {
   "id": "d5",
   "nome": "Elisa Modelo",
   "telefone": "(21) 90000-0004",
   "email": "",
   "valor": 90,
   "diaVencimento": 5,
   "observacao": "",
   "ativo": true,
   "isento": false
  },
  {
   "id": "d6",
   "nome": "Fábio Amostra",
   "telefone": "",
   "email": "",
   "valor": 35,
   "diaVencimento": 10,
   "observacao": "",
   "ativo": true,
   "isento": false
  },
  {
   "id": "d7",
   "nome": "Gabi Exemplo",
   "telefone": "(21) 90000-0006",
   "email": "",
   "valor": 45,
   "diaVencimento": 30,
   "observacao": "",
   "ativo": true,
   "isento": true
  },
  {
   "id": "d8",
   "nome": "Hugo Teste",
   "telefone": "",
   "email": "",
   "valor": 35,
   "diaVencimento": 10,
   "observacao": "",
   "ativo": false,
   "isento": false
  }
 ],
 "lancamentos": [
  {
   "id": "dl1",
   "clienteId": "d1",
   "referencia": "2026-11",
   "valor": 35,
   "vencimento": "2026-11-05",
   "forma": "PIX",
   "pago": "SIM",
   "dataPagamento": "2026-11-01",
   "obs": ""
  },
  {
   "id": "dl2",
   "clienteId": "d2",
   "referencia": "2026-11",
   "valor": 35,
   "vencimento": "2026-11-10",
   "forma": "PIX",
   "pago": "NÃO",
   "dataPagamento": "",
   "obs": ""
  },
  {
   "id": "dl3",
   "clienteId": "d3",
   "referencia": "2026-11",
   "valor": 60,
   "vencimento": "2026-11-10",
   "forma": "PIX",
   "pago": "NÃO",
   "dataPagamento": "",
   "obs": ""
  },
  {
   "id": "dl4",
   "clienteId": "d4",
   "referencia": "2026-11",
   "valor": 35,
   "vencimento": "2026-11-30",
   "forma": "PIX",
   "pago": "SIM",
   "dataPagamento": "2026-11-04",
   "obs": ""
  },
  {
   "id": "dl5",
   "clienteId": "d5",
   "referencia": "2026-11",
   "valor": 90,
   "vencimento": "2026-11-05",
   "forma": "PIX",
   "pago": "NÃO",
   "dataPagamento": "",
   "obs": ""
  },
  {
   "id": "dl6",
   "clienteId": "d6",
   "referencia": "2026-11",
   "valor": 35,
   "vencimento": "2026-11-10",
   "forma": "PIX",
   "pago": "NÃO",
   "dataPagamento": "",
   "obs": ""
  },
  {
   "id": "dl7",
   "clienteId": "d7",
   "referencia": "2026-11",
   "valor": 45,
   "vencimento": "2026-11-30",
   "forma": "PIX",
   "pago": "GRATIS",
   "dataPagamento": "",
   "obs": ""
  },
  {
   "id": "dl8",
   "clienteId": "d8",
   "referencia": "2026-11",
   "valor": 35,
   "vencimento": "2026-11-10",
   "forma": "PIX",
   "pago": "NÃO",
   "dataPagamento": "",
   "obs": ""
  }
 ],
 "config": {
  "mensagemCobranca": "Olá, {primeiro_nome}! Tudo bem? Passando para lembrar da mensalidade de {mes}, no valor de {valor}, com vencimento em {vencimento}. Qualquer dúvida é só me chamar. Obrigado!",
  "diasAlerta": 3
 }
};
