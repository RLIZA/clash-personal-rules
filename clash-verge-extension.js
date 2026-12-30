// Paste this whole file into the current subscription's extension script.
// The two remote rule lists are refreshed automatically every hour.
function main(config, profileName) {
  const base = 'https://raw.githubusercontent.com/RLIZA/clash-personal-rules/main/';
  const groupName = '国内/校园';
  const existingGroups = config['proxy-groups'] || [];
  const upstream = existingGroups.find(g => g.name !== groupName && g.type === 'select');
  const downloadProxy = upstream ? upstream.name : 'DIRECT';

  config['proxy-groups'] = [
    { name: groupName, type: 'select', proxies: downloadProxy === 'DIRECT' ? ['DIRECT'] : ['DIRECT', downloadProxy] },
    ...existingGroups.filter(g => g.name !== groupName)
  ];

  // 1. TUN 路由层排除 Tailscale 内网与局域网网段，彻底避免与 Tailscale 虚拟网卡抢路由
  const existingTun = config.tun || {};
  const excludeSet = new Set(existingTun['route-exclude-address'] || []);
  [
    '100.64.0.0/10',
    'fd7a:115c:a1e0::/48',
    '192.168.0.0/16',
    '10.0.0.0/8',
    '172.16.0.0/12'
  ].forEach(cidr => excludeSet.add(cidr));
  config.tun = {
    ...existingTun,
    'route-exclude-address': Array.from(excludeSet)
  };

  // 2. DNS 与 Fake-IP 过滤（追加而非覆盖订阅自带列表）
  const existingDns = config.dns || {};
  const fakeFilterSet = new Set(existingDns['fake-ip-filter'] || []);
  [
    '+.ts.net',
    '+.tailscale.com',
    '+.tailscale.io'
  ].forEach(d => fakeFilterSet.add(d));

  config.dns = {
    ...existingDns,
    'direct-nameserver': ['system'],
    'direct-nameserver-follow-policy': false,
    'fake-ip-filter': Array.from(fakeFilterSet),
    'nameserver-policy': {
      ...(existingDns['nameserver-policy'] || {}),
      'geosite:cn': ['system'],
      '+.163.com': ['system'],
      '+.qianwen.com': ['system'],
      '+.cityu.edu.hk': ['system']
    }
  };

  function provider(file) {
    return {
      type: 'http', behavior: 'classical', format: 'yaml',
      url: base + file,
      path: './ruleset/personal-' + file,
      interval: 3600,
      proxy: downloadProxy
    };
  }
  config['rule-providers'] = {
    ...(config['rule-providers'] || {}),
    'personal-campus': provider('campus-mainland.yaml'),
    'personal-direct': provider('direct.yaml')
  };

  // 3. 固定直连（含 Tailscale）放最前面，优先级最高
  const ownedRules = [
    'RULE-SET,personal-direct,DIRECT',
    'RULE-SET,personal-campus,' + groupName,
    'GEOSITE,cn,' + groupName
  ];
  config.rules = [...ownedRules, ...(config.rules || []).filter(rule => !ownedRules.includes(rule))];
  return config;
}
