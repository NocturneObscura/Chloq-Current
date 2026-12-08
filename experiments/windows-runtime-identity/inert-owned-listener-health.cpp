#define WIN32_LEAN_AND_MEAN
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#include <array>
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <exception>
#include <iostream>
#include <stdexcept>
#include <string>
#include <thread>
#include <vector>

namespace {
void require(bool ok,const char* reason) {if(!ok)throw std::runtime_error(reason);}
struct Handle {
  HANDLE h;
  explicit Handle(HANDLE value=nullptr):h(value){}
  ~Handle(){if(h&&h!=INVALID_HANDLE_VALUE)CloseHandle(h);}
  Handle(const Handle&)=delete;
  Handle& operator=(const Handle&)=delete;
};
struct Socket {
  SOCKET fd;
  explicit Socket(SOCKET value=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP)):fd(value){require(fd!=INVALID_SOCKET,"socket unavailable");}
  ~Socket(){closesocket(fd);}
  Socket(const Socket&)=delete;
  Socket& operator=(const Socket&)=delete;
};
struct SocketSystem {
  SocketSystem(){WSADATA data{};require(WSAStartup(MAKEWORD(2,2),&data)==0,"Winsock unavailable");}
  ~SocketSystem(){WSACleanup();}
};
struct SpawnAttributes {
  std::vector<std::uint64_t> buffer;
  LPPROC_THREAD_ATTRIBUTE_LIST list{};
  explicit SpawnAttributes(HANDLE& job){
    SIZE_T bytes=0;
    InitializeProcThreadAttributeList(nullptr,1,0,&bytes);
    require(bytes>0,"attribute size unavailable");
    buffer.resize((bytes+sizeof(std::uint64_t)-1)/sizeof(std::uint64_t));
    auto p=reinterpret_cast<LPPROC_THREAD_ATTRIBUTE_LIST>(buffer.data());
    require(InitializeProcThreadAttributeList(p,1,0,&bytes)!=0,"attribute initialization failed");
    list=p;
    if(!UpdateProcThreadAttribute(list,0,PROC_THREAD_ATTRIBUTE_JOB_LIST,&job,sizeof(job),nullptr,nullptr)){
      DeleteProcThreadAttributeList(list);
      list=nullptr;
      require(false,"atomic job attribute unavailable");
    }
  }
  ~SpawnAttributes(){if(list)DeleteProcThreadAttributeList(list);}
};
std::wstring executable(){
  std::array<wchar_t,32768> path{};
  const auto n=GetModuleFileNameW(nullptr,path.data(),static_cast<DWORD>(path.size()));
  require(n>0&&n<path.size(),"self image pathname unavailable");
  return {path.data(),n};
}
std::wstring image_path(HANDLE h){
  std::array<wchar_t,32768> path{};
  DWORD n=static_cast<DWORD>(path.size());
  require(QueryFullProcessImageNameW(h,0,path.data(),&n)!=0&&n>0&&n<path.size(),"image pathname unavailable");
  return {path.data(),n};
}
FILE_ID_INFO file_identity(HANDLE h){
  BY_HANDLE_FILE_INFORMATION attributes{};
  FILE_ID_INFO id{};
  require(h!=INVALID_HANDLE_VALUE&&GetFileInformationByHandle(h,&attributes)&&
          !(attributes.dwFileAttributes&(FILE_ATTRIBUTE_DIRECTORY|FILE_ATTRIBUTE_REPARSE_POINT))&&
          GetFileInformationByHandleEx(h,FileIdInfo,&id,sizeof(id)),"image identity unavailable");
  return id;
}
bool same_file(const FILE_ID_INFO& actual,const FILE_ID_INFO& expected){
  return actual.VolumeSerialNumber==expected.VolumeSerialNumber&&
         std::memcmp(actual.FileId.Identifier,expected.FileId.Identifier,sizeof(actual.FileId.Identifier))==0;
}
struct Original { DWORD pid; FILETIME born; };
Original observe_original(HANDLE h,HANDLE job,const FILE_ID_INFO& id){
  require(WaitForSingleObject(h,0)==WAIT_TIMEOUT,"original process not live");
  BOOL in_job=FALSE;
  require(IsProcessInJob(h,job,&in_job)&&in_job,"original process not in exact job");
  const auto path=image_path(h);
  const Handle actual(CreateFileW(path.c_str(),FILE_READ_ATTRIBUTES,FILE_SHARE_READ,nullptr,
                                 OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
  require(same_file(file_identity(actual.h),id),"unexpected image file identity");
  FILETIME born{},exit{},kernel{},user{};
  const auto pid=GetProcessId(h);
  require(pid!=0&&GetProcessTimes(h,&born,&exit,&kernel,&user)&&
          WaitForSingleObject(h,0)==WAIT_TIMEOUT,"original identity unavailable");
  return {pid,born};
}
bool same_process(const Original& a,const Original& b){
  return a.pid==b.pid&&CompareFileTime(&a.born,&b.born)==0;
}
sockaddr_in loopback(std::uint16_t port){
  sockaddr_in address{};
  address.sin_family=AF_INET;
  address.sin_addr.s_addr=htonl(INADDR_LOOPBACK);
  address.sin_port=htons(port);
  return address;
}
std::uint16_t listen_loopback(Socket& server) {
  const BOOL exclusive=TRUE;
  require(setsockopt(server.fd,SOL_SOCKET,SO_EXCLUSIVEADDRUSE,
          reinterpret_cast<const char*>(&exclusive),sizeof(exclusive))==0,"exclusive option unavailable");
  auto addr=loopback(0);
  require(bind(server.fd,reinterpret_cast<const sockaddr*>(&addr),sizeof(addr))==0&&
          listen(server.fd,1)==0,"loopback bind/listen failed");
  int n=sizeof(addr);
  require(getsockname(server.fd,reinterpret_cast<sockaddr*>(&addr),&n)==0&&
          n==sizeof(addr)&&addr.sin_family==AF_INET&&addr.sin_addr.s_addr==htonl(INADDR_LOOPBACK)&&
          addr.sin_port!=0,"not the expected loopback socket");
  return ntohs(addr.sin_port);
}
constexpr char request_health[]="GET /fixture-health HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n";
constexpr char response_health[]="HTTP/1.0 200 OK\r\nContent-Length: 7\r\nConnection: close\r\n\r\ninert!\n";
struct Deadline {
  ULONGLONG expires;
  explicit Deadline(ULONGLONG millis):expires(GetTickCount64()+millis){}
  long remaining()const {
    const auto now=GetTickCount64();
    return now>=expires?0:static_cast<long>(expires-now);
  }
  void require_open()const { require(remaining()>0,"health deadline exceeded"); }
};
void make_nonblocking(SOCKET fd) {
  u_long enabled=1;
  require(ioctlsocket(fd,FIONBIO,&enabled)==0,"nonblocking fixture socket unavailable");
}
void wait_socket(SOCKET fd,bool writable,const Deadline& budget) {
  const long remaining=budget.remaining();
  require(remaining>0,"health deadline exceeded");
  timeval timeout{remaining/1000,(remaining%1000)*1000};
  fd_set ready,errors;
  FD_ZERO(&ready);FD_ZERO(&errors);
  FD_SET(fd,&ready);FD_SET(fd,&errors);
  const auto result=select(0,writable?nullptr:&ready,writable?&ready:nullptr,&errors,&timeout);
  require(result>0&&!FD_ISSET(fd,&errors)&&FD_ISSET(fd,&ready),"health socket not ready");
  budget.require_open();
}
template<std::size_t N>
void send_exact(SOCKET fd,const char (&message)[N],const Deadline& budget) {
  int offset=0;
  constexpr int count=static_cast<int>(N-1);
  while(offset<count){
    wait_socket(fd,true,budget);
    const int sent=send(fd,message+offset,count-offset,0);
    if(sent==SOCKET_ERROR&&WSAGetLastError()==WSAEWOULDBLOCK)continue;
    require(sent>0,"health fixture send failed");
    offset+=sent;
  }
}
template<std::size_t N>
void receive_exact(SOCKET fd,const char (&expected)[N],const Deadline& budget) {
  std::array<char,N> message{};
  int offset=0;
  constexpr int count=static_cast<int>(N-1);
  while(offset<count){
    wait_socket(fd,false,budget);
    const int received=recv(fd,message.data()+offset,count-offset,0);
    if(received==SOCKET_ERROR&&WSAGetLastError()==WSAEWOULDBLOCK)continue;
    require(received>0,"health fixture response was incomplete");
    offset+=received;
  }
  require(std::memcmp(message.data(),expected,N-1)==0,"unexpected fixture health message");
}
void expect_eof(SOCKET fd,const Deadline& budget) {
  char extra{};
  for(;;){
    wait_socket(fd,false,budget);
    const int received=recv(fd,&extra,1,0);
    if(received==SOCKET_ERROR&&WSAGetLastError()==WSAEWOULDBLOCK)continue;
    require(received==0,"extra bytes after fixed health message");
    return;
  }
}
void serve_health(Socket& listener,const Deadline& budget) {
  make_nonblocking(listener.fd);
  wait_socket(listener.fd,false,budget);
  Socket client(accept(listener.fd,nullptr,nullptr));
  make_nonblocking(client.fd);
  receive_exact(client.fd,request_health,budget);
  expect_eof(client.fd,budget);
  send_exact(client.fd,response_health,budget);
  require(shutdown(client.fd,SD_SEND)==0,"could not finish fixture response");
}
void check_health(std::uint16_t port,const Deadline& budget) {
  Socket client;
  make_nonblocking(client.fd);
  const auto address=loopback(port);
  if(connect(client.fd,reinterpret_cast<const sockaddr*>(&address),sizeof(address))==SOCKET_ERROR){
    require(WSAGetLastError()==WSAEWOULDBLOCK,"fixture connect failed");
    wait_socket(client.fd,true,budget);
    int error=0,n=sizeof(error);
    require(getsockopt(client.fd,SOL_SOCKET,SO_ERROR,reinterpret_cast<char*>(&error),&n)==0&&
            error==0,"fixture socket connection failed");
  }
  send_exact(client.fd,request_health,budget);
  require(shutdown(client.fd,SD_SEND)==0,"could not finish fixture request");
  receive_exact(client.fd,response_health,budget);
  expect_eof(client.fd,budget);
  budget.require_open();
}
template<class Table>
std::vector<std::uint64_t> tcp_table(ULONG family){
  for(int attempt=0;attempt<4;++attempt){
    ULONG size=0;
    require(GetExtendedTcpTable(nullptr,&size,FALSE,family,TCP_TABLE_OWNER_PID_LISTENER,0)==
            ERROR_INSUFFICIENT_BUFFER&&size>=offsetof(Table,table)&&size<=1024*1024,"TCP table size unavailable");
    std::vector<std::uint64_t> data((size+sizeof(std::uint64_t)-1)/sizeof(std::uint64_t));
    const auto result=GetExtendedTcpTable(data.data(),&size,FALSE,family,TCP_TABLE_OWNER_PID_LISTENER,0);
    if(result==ERROR_INSUFFICIENT_BUFFER)continue;
    require(result==NO_ERROR&&size>=offsetof(Table,table)&&size<=data.size()*sizeof(std::uint64_t),
            "TCP table unavailable");
    const auto* table=reinterpret_cast<const Table*>(data.data());
    require(table->dwNumEntries<=(size - offsetof(Table,table))/sizeof(table->table[0]),"TCP table truncated");
    return data;
  }
  throw std::runtime_error("TCP table was unstable");
}
std::uint16_t port(DWORD field){return ntohs(static_cast<u_short>(field&0xffff));}
std::uint16_t pick_original_listener(DWORD pid) {
  const auto data=tcp_table<MIB_TCPTABLE_OWNER_PID>(AF_INET);
  const auto* table=reinterpret_cast<const MIB_TCPTABLE_OWNER_PID*>(data.data());
  std::uint16_t found=0;
  for(DWORD i=0;i<table->dwNumEntries;++i){
    const auto& row=table->table[i];
    if(row.dwOwningPid!=pid)continue;
    require(found==0&&row.dwState==MIB_TCP_STATE_LISTEN&&row.dwLocalAddr==htonl(INADDR_LOOPBACK)&&
            port(row.dwLocalPort)!=0,"original process listener not uniquely loopback");
    found=port(row.dwLocalPort);
  }
  return found;
}
bool exact_listener(HANDLE child,HANDLE job,const Original& expected,const FILE_ID_INFO& image,std::uint16_t p) {
  if(!p||!same_process(observe_original(child,job,image),expected))return false;
  const auto v4=tcp_table<MIB_TCPTABLE_OWNER_PID>(AF_INET);
  const auto v6=tcp_table<MIB_TCP6TABLE_OWNER_PID>(AF_INET6);
  const auto* four=reinterpret_cast<const MIB_TCPTABLE_OWNER_PID*>(v4.data());
  const auto* six=reinterpret_cast<const MIB_TCP6TABLE_OWNER_PID*>(v6.data());
  unsigned matches=0;
  for(DWORD i=0;i<four->dwNumEntries;++i){
    const auto& row=four->table[i];
    if(port(row.dwLocalPort)==p){
      if(row.dwOwningPid!=expected.pid||row.dwLocalAddr!=htonl(INADDR_LOOPBACK)||
         row.dwState!=MIB_TCP_STATE_LISTEN)return false;
      ++matches;
    } else if(row.dwOwningPid==expected.pid)return false;
  }
  for(DWORD i=0;i<six->dwNumEntries;++i){
    const auto& row=six->table[i];
    if(port(row.dwLocalPort)==p||row.dwOwningPid==expected.pid)return false;
  }
  return matches==1&&same_process(observe_original(child,job,image),expected);
}
bool rebind_refused(std::uint16_t p) {
  const Socket probe;
  const BOOL exclusive=TRUE;
  require(setsockopt(probe.fd,SOL_SOCKET,SO_EXCLUSIVEADDRUSE,
        reinterpret_cast<const char*>(&exclusive),sizeof(exclusive))==0,"probe exclusive option unavailable");
  const auto addr=loopback(p);
  const auto rv=bind(probe.fd,reinterpret_cast<const sockaddr*>(&addr),sizeof(addr));
  const int error=WSAGetLastError();
  return rv==SOCKET_ERROR&&(error==WSAEADDRINUSE||error==WSAEACCES);
}
} // namespace

int wmain(int argc,wchar_t** argv) {
  try{
    const SocketSystem sockets;
    if(argc==2&&std::wstring(argv[1])==L"--inert-child"){
      Socket listener;
      static_cast<void>(listen_loopback(listener));
      const Deadline lifetime(12000);
      serve_health(listener,lifetime);
      const long remaining=lifetime.remaining();
      if(remaining>0)Sleep(static_cast<DWORD>(remaining)); // Keep the original live for post-exchange verification.
      return 0;
    }
    require(argc==1,"unexpected arguments");
    const auto self=executable();
    const Handle image(CreateFileW(self.c_str(),FILE_READ_ATTRIBUTES,FILE_SHARE_READ,nullptr,
                                 OPEN_EXISTING,FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
    const auto pinned=file_identity(image.h);
    Handle job(CreateJobObjectW(nullptr,nullptr));
    require(job.h!=nullptr,"job unavailable");
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION caps{};
    caps.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
    require(SetInformationJobObject(job.h,JobObjectExtendedLimitInformation,&caps,sizeof(caps))!=0,
            "kill-on-close unavailable");
    SpawnAttributes attrs(job.h);
    STARTUPINFOEXW si{};
    si.StartupInfo.cb=sizeof(si);
    si.lpAttributeList=attrs.list;
    PROCESS_INFORMATION out{};
    auto command=L"\""+self+L"\" --inert-child";
    require(CreateProcessW(self.c_str(),command.data(),nullptr,nullptr,FALSE,
             EXTENDED_STARTUPINFO_PRESENT|CREATE_SUSPENDED,nullptr,nullptr,&si.StartupInfo,&out)!=0,
            "creation of suspended self fixture failed");
    const Handle child(out.hProcess),thread(out.hThread);
    const auto original=observe_original(child.h,job.h,pinned);
    require(pick_original_listener(original.pid)==0,"suspended fixture unexpectedly listening");
    require(ResumeThread(thread.h)==1,"resume exact original failed");
    Socket canary;
    const auto other=listen_loopback(canary);
    std::uint16_t p=0;
    const auto start=GetTickCount64();
    while(!p&&GetTickCount64()-start<4000){
      require(same_process(observe_original(child.h,job.h,pinned),original),"original changed before listener publication");
      p=pick_original_listener(original.pid);
      if(!p)Sleep(10);
    }
    const Deadline exchange(4000);
    require(p&&p!=other&&exact_listener(child.h,job.h,original,pinned,p),"listener ownership before health not proven");
    exchange.require_open();
    check_health(p,exchange);
    require(exact_listener(child.h,job.h,original,pinned,p),"listener ownership after health not proven");
    exchange.require_open();
    auto wrong_birth=original;
    wrong_birth.born.dwLowDateTime^=1U;
    auto wrong_image=pinned;
    wrong_image.FileId.Identifier[0]^=1U;
    bool wrong_file_rejected=false;
    try{static_cast<void>(exact_listener(child.h,job.h,original,wrong_image,p));}
    catch(const std::exception& e){wrong_file_rejected=std::string(e.what())=="unexpected image file identity";}
    require(wrong_file_rejected&&!exact_listener(child.h,job.h,wrong_birth,pinned,p)&&
            !exact_listener(child.h,job.h,original,pinned,other),"negative identity control was accepted");
    require(rebind_refused(p)&&exact_listener(child.h,job.h,original,pinned,p),"exclusive live listener check failed");
    // Same fixed response on a different, still unrelated loopback listener.
    // The successful exchange is not proof of ownership by the original.
    const Deadline canary_exchange(2500);
    std::exception_ptr canary_error;
    {
      std::jthread worker([&] {
        try{serve_health(canary,canary_exchange);}
        catch(...){canary_error=std::current_exception();}
      });
      check_health(other,canary_exchange);
    }
    if(canary_error)std::rethrow_exception(canary_error);
    require(!exact_listener(child.h,job.h,original,pinned,other),"healthy replica incorrectly verified as original");
    require(TerminateJobObject(job.h,0)!=0&&WaitForSingleObject(child.h,4000)==WAIT_OBJECT_0,
           "could not drain original job");
    JOBOBJECT_BASIC_ACCOUNTING_INFORMATION counts{};
    require(QueryInformationJobObject(job.h,JobObjectBasicAccountingInformation,&counts,sizeof(counts),nullptr)&&
            counts.ActiveProcesses==0,"original job not empty");
    bool stale_rejected=false;
    try{static_cast<void>(exact_listener(child.h,job.h,original,pinned,p));}
    catch(const std::exception& e){stale_rejected=std::string(e.what())=="original process not live";}
    require(stale_rejected&&rebind_refused(other),"stale handle or unrelated canary control failed");
    std::cout << "{\"originalHandle\":true,\"sameFixtureImage\":true,\"exclusiveLoopback\":true,"
                 "\"healthBeforeAfterOwned\":true,\"healthyReplicaRejected\":true,"
                 "\"wrongImageBirthListenerRejected\":true,\"staleHandleRejected\":true,"
                 "\"jobDrained\":true,\"canaryIntact\":true}\n";
    return 0;
  }catch(const std::exception& err){
    std::cerr<<err.what()<<'\n';
    return 1;
  }
}
