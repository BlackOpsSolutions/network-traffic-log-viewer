Decription of Data in Sample.txt

Key Fields Explained:
ts: Timestamp of the connection start (in Unix epoch format). 
uid: Unique identifier for the connection session. 
id.orig_h / id.resp_h: Source and destination IP addresses. 
id.orig_p / id.resp_p: Source and destination ports. 
proto: Transport protocol (e.g., tcp, udp, icmp). 
service: Application-layer service (e.g., http, dns, smtp).
duration: Connection duration in seconds. 
orig_bytes / resp_bytes: Number of bytes sent from origin to response host. 
conn_state: Connection state (e.g., SF = Session established, FIN received).
local_orig / local_resp: Whether the origin or response host is local to the sensor. 
history: Connection history flags (e.g., ShADadFf indicates specific connection behavior). 
orig_pkts / resp_pkts: Number of packets sent in each direction. 
ip_proto: IP protocol version (e.g., 6 for IPv6, 4 for IPv4).