// Inert Windows same-volume publication fixture. No caller paths, project data, key, network, or runtime.
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <aclapi.h>
#include <shlobj.h>
#include <objbase.h>
#include <knownfolders.h>
#include <algorithm>
#include <array>
#include <cstring>
#include <iostream>
#include <iterator>
#include <stdexcept>
#include <string>
#include <vector>

struct Handle {
  HANDLE h;
  explicit Handle(HANDLE value = INVALID_HANDLE_VALUE) : h(value) {}
  ~Handle() { close(); }
  void close() { if (h && h != INVALID_HANDLE_VALUE) CloseHandle(h); h = INVALID_HANDLE_VALUE; }
  Handle(const Handle&) = delete;
  Handle& operator=(const Handle&) = delete;
};
struct VerifiedEmptyStageCleanup {
  const Handle& handle;
  ~VerifiedEmptyStageCleanup() {
    if (handle.h && handle.h != INVALID_HANDLE_VALUE) {
      FILE_DISPOSITION_INFO drop{TRUE};
      SetFileInformationByHandle(handle.h,FileDispositionInfo,&drop,sizeof(drop));
    }
  }
};
struct LocalMem { PSECURITY_DESCRIPTOR p = nullptr; ~LocalMem(){ if (p) LocalFree(p); } };
struct ShellMem { PWSTR p = nullptr; ~ShellMem(){ if (p) CoTaskMemFree(p); } };
void ensure(bool pass,const char* fixed) { if (!pass) throw std::runtime_error(fixed); }

std::vector<BYTE> current_user() {
  Handle token;
  ensure(OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &token.h) != 0, "TOKEN_OPEN_FAILED");
  DWORD bytes=0;
  GetTokenInformation(token.h,TokenUser,nullptr,0,&bytes);
  ensure(GetLastError()==ERROR_INSUFFICIENT_BUFFER && bytes>=sizeof(TOKEN_USER) && bytes<=65536,
         "TOKEN_IDENTITY_SIZE_UNAVAILABLE");
  std::vector<BYTE> buffer(bytes);
  ensure(GetTokenInformation(token.h,TokenUser,buffer.data(),bytes,&bytes)!=0, "TOKEN_IDENTITY_UNAVAILABLE");
  const auto* info=reinterpret_cast<const TOKEN_USER*>(buffer.data());
  ensure(info->User.Sid && IsValidSid(info->User.Sid), "TOKEN_SID_INVALID");
  std::vector<BYTE> identity(GetLengthSid(info->User.Sid));
  ensure(CopySid(static_cast<DWORD>(identity.size()),identity.data(),info->User.Sid)!=0, "TOKEN_SID_COPY_FAILED");
  return identity;
}

struct PrivateAcl {
  std::vector<BYTE> bytes;
  SECURITY_DESCRIPTOR desc{};
  SECURITY_ATTRIBUTES attrs{};
  explicit PrivateAcl(PSID identity)
      : bytes(sizeof(ACL)+sizeof(ACCESS_ALLOWED_ACE)-sizeof(DWORD)+GetLengthSid(identity)) {
    auto* p=reinterpret_cast<PACL>(bytes.data());
    ensure(InitializeAcl(p,static_cast<DWORD>(bytes.size()),ACL_REVISION)!=0 &&
           AddAccessAllowedAce(p,ACL_REVISION,FILE_ALL_ACCESS,identity)!=0, "FIXTURE_ACL_BUILD_FAILED");
    ensure(InitializeSecurityDescriptor(&desc, SECURITY_DESCRIPTOR_REVISION)!=0 &&
           SetSecurityDescriptorOwner(&desc,identity,FALSE)!=0 &&
           SetSecurityDescriptorDacl(&desc,TRUE,p,FALSE)!=0 &&
           SetSecurityDescriptorControl(&desc,SE_DACL_PROTECTED,SE_DACL_PROTECTED)!=0, "FIXTURE_ACL_CONTEXT_FAILED");
    attrs.nLength=sizeof(attrs); attrs.lpSecurityDescriptor=&desc; attrs.bInheritHandle=FALSE;
  }
};
bool exact_acl(PSID actualOwner,PACL dacl,SECURITY_DESCRIPTOR_CONTROL control,PSID expected) {
  if (!actualOwner || !expected || !IsValidSid(actualOwner) || !IsValidSid(expected) ||
      !EqualSid(actualOwner,expected) || !(control & SE_DACL_PRESENT) ||
      !(control & SE_DACL_PROTECTED) || !dacl || !IsValidAcl(dacl) || dacl->AceCount!=1) return false;
  void* raw=nullptr;
  if (!GetAce(dacl,0,&raw) || !raw) return false;
  const auto* ace=static_cast<const ACCESS_ALLOWED_ACE*>(raw);
  if (ace->Header.AceType!=ACCESS_ALLOWED_ACE_TYPE || ace->Header.AceFlags!=0 ||
      ace->Header.AceSize<sizeof(ACCESS_ALLOWED_ACE) ||
      ace->Header.AceSize<sizeof(ACCESS_ALLOWED_ACE)-sizeof(DWORD)+GetLengthSid(expected) ||
      ace->Mask!=FILE_ALL_ACCESS) return false;
  auto* aceSid=const_cast<DWORD*>(&ace->SidStart);
  return IsValidSid(aceSid) && EqualSid(aceSid,expected);
}
void verify_acl(HANDLE h,PSID expected) {
  LocalMem descriptor;
  PSID owner=nullptr; PACL dacl=nullptr; SECURITY_DESCRIPTOR_CONTROL control=0; DWORD rev=0;
  ensure(GetSecurityInfo(h,SE_FILE_OBJECT,OWNER_SECURITY_INFORMATION|DACL_SECURITY_INFORMATION,
                         &owner,nullptr,&dacl,nullptr,&descriptor.p)==ERROR_SUCCESS &&
         descriptor.p && GetSecurityDescriptorControl(descriptor.p,&control,&rev)!=0, "HANDLE_ACL_UNAVAILABLE");
  ensure(exact_acl(owner,dacl,control,expected), "HANDLE_ACL_NOT_PRIVATE_TO_CURRENT_USER");
  alignas(DWORD) std::array<BYTE,SECURITY_MAX_SID_SIZE> unrelated{};
  DWORD unrelatedSize=static_cast<DWORD>(unrelated.size());
  ensure(CreateWellKnownSid(WinWorldSid,nullptr,unrelated.data(),&unrelatedSize)!=0 &&
         !exact_acl(nullptr,dacl,control,expected) && !exact_acl(owner,nullptr,control,expected) &&
         !exact_acl(owner,dacl,static_cast<SECURITY_DESCRIPTOR_CONTROL>(control & ~SE_DACL_PROTECTED),expected) &&
         !exact_acl(owner,dacl,control,unrelated.data()), "ACL_NEGATIVE_CONTROL_FAILED");
}

void verify_type(HANDLE h, bool directory) {
  FILE_ATTRIBUTE_TAG_INFO tags{};
  ensure(GetFileType(h)==FILE_TYPE_DISK &&
         GetFileInformationByHandleEx(h,FileAttributeTagInfo,&tags,sizeof(tags))!=0, "HANDLE_TYPE_UNAVAILABLE");
  ensure(!(tags.FileAttributes & FILE_ATTRIBUTE_REPARSE_POINT) &&
         ((tags.FileAttributes & FILE_ATTRIBUTE_DIRECTORY)!=0)==directory, "HANDLE_REPARSE_OR_WRONG_TYPE");
}
FILE_ID_INFO identity(HANDLE h) {
  FILE_ID_INFO out{};
  ensure(GetFileInformationByHandleEx(h,FileIdInfo,&out,sizeof(out))!=0 &&
         std::any_of(std::begin(out.FileId.Identifier),std::end(out.FileId.Identifier),[](BYTE a){return a!=0;}),
         "RETAINED_HANDLE_ID_UNAVAILABLE");
  return out;
}
bool same_identity(const FILE_ID_INFO& left,const FILE_ID_INFO& right) {
  return left.VolumeSerialNumber==right.VolumeSerialNumber &&
         std::memcmp(left.FileId.Identifier,right.FileId.Identifier,sizeof(left.FileId.Identifier))==0;
}
std::wstring canonical(HANDLE h) {
  std::wstring out(32768,L'\0');
  const DWORD n=GetFinalPathNameByHandleW(h,&out[0],static_cast<DWORD>(out.size()),FILE_NAME_NORMALIZED|VOLUME_NAME_DOS);
  ensure(n>0 && n<out.size(), "HANDLE_PATH_UNAVAILABLE");
  out.resize(n);
  ensure(out.rfind(L"\\\\?\\",0)==0 && out.size()>7 && out[5]==L':' && out[6]==L'\\', "HANDLE_NOT_ON_LOCAL_VOLUME");
  return out;
}
bool equal_path(const std::wstring& a,const std::wstring& b) {
  return CompareStringOrdinal(a.c_str(),static_cast<int>(a.size()),b.c_str(),static_cast<int>(b.size()),TRUE)==CSTR_EQUAL;
}

int wmain(int argc,wchar_t**) {
  try {
    ensure(argc==1,"ARGUMENTS_REFUSED");
    auto sid=current_user();
    PrivateAcl acl(sid.data());
    ShellMem folder;
    ensure(SUCCEEDED(SHGetKnownFolderPath(FOLDERID_LocalAppData,KF_FLAG_DEFAULT,nullptr,&folder.p)) &&
           folder.p, "PRIVATE_PARENT_UNAVAILABLE");
    const std::wstring parent(folder.p);
    Handle parentHandle(CreateFileW(parent.c_str(),FILE_READ_ATTRIBUTES,
       FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,
       FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
    ensure(parentHandle.h!=INVALID_HANDLE_VALUE,"PRIVATE_PARENT_OPEN_FAILED");
    verify_type(parentHandle.h,true);
    ensure(equal_path(canonical(parentHandle.h),L"\\\\?\\"+parent),"PRIVATE_PARENT_PATH_NOT_CANONICAL");

    wchar_t filesystem[32]{};
    DWORD systemFlags=0;
    const std::wstring drive=parent.substr(0,3);
    ensure(GetDriveTypeW(drive.c_str())==DRIVE_FIXED &&
           GetVolumeInformationByHandleW(parentHandle.h,nullptr,0,nullptr,nullptr,&systemFlags,
                                            filesystem,static_cast<DWORD>(std::size(filesystem))) &&
           equal_path(filesystem,L"NTFS") && (systemFlags&FILE_PERSISTENT_ACLS),"LOCAL_NTFS_ACL_REQUIRED");
    GUID suffix{}; wchar_t guid[40]{};
    ensure(SUCCEEDED(CoCreateGuid(&suffix)) && StringFromGUID2(suffix,guid,40)>0,"FIXTURE_NAME_UNAVAILABLE");
    const std::wstring stage=canonical(parentHandle.h)+L"\\CHLOQ-Publication-Fixture-"+guid;
    ensure(CreateDirectoryW(stage.c_str(),&acl.attrs)!=0,"EXCLUSIVE_STAGE_CREATE_FAILED");
    Handle stageHandle(CreateFileW(stage.c_str(),FILE_READ_ATTRIBUTES|READ_CONTROL|DELETE,
       FILE_SHARE_READ|FILE_SHARE_WRITE,nullptr,OPEN_EXISTING,
       FILE_FLAG_BACKUP_SEMANTICS|FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
    ensure(stageHandle.h!=INVALID_HANDLE_VALUE,"STAGE_HANDLE_UNAVAILABLE");
    verify_type(stageHandle.h,true); verify_acl(stageHandle.h,sid.data());
    ensure(equal_path(canonical(stageHandle.h),stage),"STAGE_PATH_MISMATCH");
    const auto stageId=identity(stageHandle.h);
    const VerifiedEmptyStageCleanup stageCleanup{stageHandle};

    const std::wstring final=stage+static_cast<wchar_t>(92)+L"record.dat", pending=stage+static_cast<wchar_t>(92)+L"pending.dat";
    constexpr DWORD shares=FILE_SHARE_READ|FILE_SHARE_DELETE;
    static constexpr char old_bytes[]="CHLOQ inert revision 1\n";
    static constexpr char new_bytes[]="CHLOQ inert revision 2; exact full record\n";
    const auto verify_named=[&](HANDLE handle,const std::wstring& name){
      verify_type(handle,false);
      verify_acl(handle,sid.data());
      BY_HANDLE_FILE_INFORMATION data{};
      ensure(GetFileInformationByHandle(handle,&data)&&data.nNumberOfLinks==1,"NAMED_LINK_COUNT_UNSAFE");
      const auto info=identity(handle);
      ensure(info.VolumeSerialNumber==stageId.VolumeSerialNumber&&
             equal_path(canonical(handle),name),"NAMED_PATH_OR_VOLUME_UNSAFE");
      return info;
    };
    const auto write_fixed=[&](const std::wstring& name,const char* bytes,DWORD count){
      Handle file(CreateFileW(name.c_str(),GENERIC_WRITE|FILE_READ_ATTRIBUTES|READ_CONTROL,
          shares,&acl.attrs,CREATE_NEW,FILE_FLAG_OPEN_REPARSE_POINT|FILE_FLAG_WRITE_THROUGH,nullptr));
      ensure(file.h!=INVALID_HANDLE_VALUE,"EXCLUSIVE_SYNTHETIC_FILE_CREATE_FAILED");
      const auto before=verify_named(file.h,name);
      DWORD n=0;
      ensure(WriteFile(file.h,bytes,count,&n,nullptr)&&n==count&&FlushFileBuffers(file.h),
             "EXACT_SYNTHETIC_FLUSH_FAILED");
      ensure(same_identity(verify_named(file.h,name),before),"WRITER_FILE_IDENTITY_CHANGED");
      return before;
    };
    const auto read_fixed=[&](HANDLE file,const std::wstring& name,const FILE_ID_INFO& expected,
                              const char* bytes,DWORD count){
      ensure(file!=INVALID_HANDLE_VALUE&&same_identity(verify_named(file,name),expected),"READER_FILE_IDENTITY_CHANGED");
      std::array<char,128> data{};
      DWORD n=0;
      ensure(count<data.size()&&ReadFile(file,data.data(),static_cast<DWORD>(data.size()),&n,nullptr)&&
             n==count&&std::memcmp(data.data(),bytes,count)==0,"EXACT_SYNTHETIC_READBACK_FAILED");
    };
    const auto old_id=write_fixed(final,old_bytes,static_cast<DWORD>(sizeof(old_bytes)-1));
    const auto new_id=write_fixed(pending,new_bytes,static_cast<DWORD>(sizeof(new_bytes)-1));
    ensure(!same_identity(old_id,new_id),"STAGE_AND_FINAL_IDENTITY_COLLISION");
    {
      Handle prior(CreateFileW(final.c_str(),GENERIC_READ,shares,nullptr,OPEN_EXISTING,
                               FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
      read_fixed(prior.h,final,old_id,old_bytes,static_cast<DWORD>(sizeof(old_bytes)-1));
      Handle source(CreateFileW(pending.c_str(),GENERIC_READ,shares,nullptr,OPEN_EXISTING,
                                FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
      read_fixed(source.h,pending,new_id,new_bytes,static_cast<DWORD>(sizeof(new_bytes)-1));
    }
    ensure(same_identity(stageId,identity(stageHandle.h))&&equal_path(canonical(stageHandle.h),stage),
           "BEFORE_MOVE_STAGE_CHANGED");
    ensure(MoveFileExW(pending.c_str(),final.c_str(),MOVEFILE_REPLACE_EXISTING|MOVEFILE_WRITE_THROUGH)!=0,
           "SYNTHETIC_MOVE_UNCONFIRMED");
    Handle published(CreateFileW(final.c_str(),GENERIC_READ|DELETE,shares,nullptr,OPEN_EXISTING,
                                 FILE_FLAG_OPEN_REPARSE_POINT,nullptr));
    read_fixed(published.h,final,new_id,new_bytes,static_cast<DWORD>(sizeof(new_bytes)-1));
    ensure(same_identity(stageId,identity(stageHandle.h))&&equal_path(canonical(stageHandle.h),stage),
           "AFTER_MOVE_STAGE_CHANGED");
    const auto leftover_stage=GetFileAttributesW(pending.c_str());
    ensure(leftover_stage==INVALID_FILE_ATTRIBUTES&&GetLastError()==ERROR_FILE_NOT_FOUND,
           "PENDING_NAME_STILL_PRESENT");
    FILE_DISPOSITION_INFO drop_published{TRUE};
    ensure(SetFileInformationByHandle(published.h,FileDispositionInfo,&drop_published,sizeof(drop_published))!=0,
           "EXACT_PUBLISHED_FILE_CLEANUP_FAILED");
    published.close();
    FILE_DISPOSITION_INFO drop{TRUE};
    ensure(SetFileInformationByHandle(stageHandle.h,FileDispositionInfo,&drop,sizeof(drop))!=0,
           "STAGE_HANDLE_CLEANUP_FAILED");
    stageHandle.close();
    const auto leftover=GetFileAttributesW(stage.c_str());
    const DWORD cleanupError=GetLastError();
    ensure(leftover==INVALID_FILE_ATTRIBUTES && (cleanupError==ERROR_FILE_NOT_FOUND || cleanupError==ERROR_PATH_NOT_FOUND),
           "STAGE_CLEANUP_NOT_VERIFIED");
    std::cout<<"{\"scope\":\"synthetic_only\",\"private_acl\":true,\"file_flush\":true,"
                "\"same_volume_replace\":true,\"exact_new_file_identity_and_bytes\":true,"
                "\"cleanup\":true,\"crash_or_power_loss_verified\":false}\n";
    return 0;
  } catch (const std::exception& err) {
    std::cerr<<err.what()<<'\n'; return 1;
  }
}
