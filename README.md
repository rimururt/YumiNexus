
# Yumi Nexus
Plataforma inteligente de bots, IA e automação do Yumi Studio.

## Serviços

- Yumi Bot — automação para Discord.
- Yumi AI — assistente inteligente.
- Yumi Dashboard — painel de controle online.

## Tecnologias

- Cloudflare Workers
- Cloudflare Secrets
- JavaScript
- Gemini API
- Python (bot)

## Configurações do Cloudflare

Worker: `yumi-nexus`

### Secrets necessários

| Nome | Finalidade |
|---|---|
| `GEMINI_API_KEY` | Acesso à API Gemini |
| `DISCORD_TOKEN` | Autenticação do bot Discord |
| `BOT_API_SECRET` | Comunicação segura entre bot e servidor |

Os dois últimos serão cadastrados quando a integração do bot for implementada.

### Regras de segurança

1. Nunca colocar valores secretos no GitHub.
2. Cadastrar segredos pelo painel do Cloudflare.
3. Nunca declarar um secret dentro de `vars` no Wrangler.
4. Não compartilhar chaves em conversas ou capturas de tela.
5. Conferir o ambiente de produção após cada implantação.
6. Manter este inventário atualizado quando novas variáveis forem necessárias.

## Implantação

Comando utilizado:

`npx wrangler deploy`

Após cada implantação, verificar se o Worker correto continua publicado e se os secrets necessários permanecem configurados.

## Desenvolvimento

Projeto mantido pelo Yumi Studio.
